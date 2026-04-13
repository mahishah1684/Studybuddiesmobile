const express = require('express');
const fs = require('fs');
const mongoose = require('mongoose');

const router = express.Router();
const upload = require('./upload-file');
const Note = require('./file-info');
const authMiddleware = require('../auth');

function normalizeGroupId(value) {
  const next = String(value || '').trim();
  return next ? next : null;
}

function normalizeGroupName(value) {
  const next = String(value || '').trim();
  return next ? next : null;
}

function normalizeEmail(value) {
  return String(value || '').trim().toLowerCase();
}

function buildGroupIdClauses(groupId) {
  const raw = normalizeGroupId(groupId);
  if (!raw) return [];
  const numeric = Number(raw);
  const clauses = [{ GroupID: raw }];
  if (Number.isFinite(numeric)) clauses.push({ GroupID: numeric });
  return clauses;
}

function buildGroupIdValues(groupId) {
  const raw = normalizeGroupId(groupId);
  if (!raw) return [];
  const numeric = Number(raw);
  return Number.isFinite(numeric) ? [raw, numeric] : [raw];
}

function buildGroupMemberLookup(userId, email) {
  const rawUserId = String(userId || '').trim();
  const numericUserId = Number(rawUserId);
  const clauses = [];

  if (rawUserId) {
    clauses.push({ 'Members.userId': rawUserId });
  }
  if (Number.isFinite(numericUserId)) {
    clauses.push({ 'Members.userId': numericUserId });
  }

  const normalizedEmail = normalizeEmail(email);
  if (normalizedEmail) {
    clauses.push({ 'Members.email': normalizedEmail });
  }

  return clauses.length > 0 ? { $or: clauses } : null;
}

async function getUsersDb() {
  const client = mongoose.connection?.getClient?.();
  if (!client) {
    throw new Error('Database connection is not ready.');
  }
  return client.db('Users');
}

async function resolveUserEmail(userId) {
  const db = await getUsersDb();
  const rawUserId = String(userId || '').trim();
  const numericUserId = Number(rawUserId);

  const account = await db.collection('Accounts').findOne(
    {
      $or: [
        ...(rawUserId ? [{ UserID: rawUserId }] : []),
        ...(Number.isFinite(numericUserId) ? [{ UserID: numericUserId }] : []),
      ],
    },
    { projection: { Email: 1 } },
  );

  return normalizeEmail(account?.Email);
}

async function getAccessibleGroups(userId) {
  const db = await getUsersDb();
  const userEmail = await resolveUserEmail(userId);
  const lookup = buildGroupMemberLookup(userId, userEmail);
  if (!lookup) return [];

  const groups = await db
    .collection('Groups')
    .find(lookup, { projection: { GroupID: 1, Name: 1 } })
    .toArray();
  return groups;
}

async function getAccessibleNotesQuery(userId) {
  const normalizedUserId = String(userId || '').trim();
  const numericUserId = Number(normalizedUserId);
  const groups = await getAccessibleGroups(userId);

  const groupIdValues = [...new Set(groups.flatMap(group => buildGroupIdValues(group.GroupID)))];
  const groupNames = [
    ...new Set(
      groups
        .map(group => normalizeGroupName(group.Name))
        .filter(Boolean),
    ),
  ];

  return {
    $or: [
      { user: normalizedUserId },
      ...(Number.isFinite(numericUserId) ? [{ user: numericUserId }, { UserID: numericUserId }] : []),
      ...(groupIdValues.length > 0 ? [{ groupId: { $in: groupIdValues } }, { GroupID: { $in: groupIdValues } }] : []),
      ...(groupNames.length > 0
        ? [{ groupName: { $in: groupNames } }, { GroupName: { $in: groupNames } }, { group: { $in: groupNames } }]
        : []),
    ],
  };
}

router.post(
  '/upload',
  authMiddleware,
  (req, res, next) => {
    upload.single('note')(req, res, err => {
      if (err) return res.status(400).json({ error: err.message });
      return next();
    });
  },
  async (req, res) => {
    try {
      if (!req.file) {
        return res.status(400).json({ error: 'No file uploaded.' });
      }

      const requestedGroupId = normalizeGroupId(req.body.groupId || req.body.GroupID);
      const requestedGroupName = normalizeGroupName(req.body.groupName || req.body.GroupName || req.body.group);

      let resolvedGroupId = requestedGroupId;
      let resolvedGroupName = requestedGroupName;

      if (requestedGroupId || requestedGroupName) {
        const db = await getUsersDb();
        const userEmail = await resolveUserEmail(req.user.id);
        const membershipLookup = buildGroupMemberLookup(req.user.id, userEmail);

        if (!membershipLookup) {
          return res.status(403).json({ error: 'Unable to verify group membership for upload.' });
        }

        const idClauses = buildGroupIdClauses(requestedGroupId);
        const nameClauses = requestedGroupName
          ? [{ Name: { $regex: `^${requestedGroupName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, $options: 'i' } }]
          : [];

        const group = await db.collection('Groups').findOne({
          $and: [
            { $or: [...idClauses, ...nameClauses] },
            membershipLookup,
          ],
        });

        if (!group) {
          return res.status(403).json({ error: 'You can only upload files to groups you belong to.' });
        }

        resolvedGroupId = normalizeGroupId(group.GroupID);
        resolvedGroupName = normalizeGroupName(group.Name);
      }

      let extractedText = null;
      let summary = null;

      try {
        const textExtraction = require('./ai-integration/extract-text');
        const contentSummary = require('./ai-integration/summarize');
        extractedText = await textExtraction(req.file.path, req.file.mimetype);
        summary = await contentSummary(req.file.path, req.file.mimetype, extractedText);
      } catch (processingError) {
        console.warn('Note processing failed, saving uploaded file without extracted text:', processingError.message);
      }

      const note = await Note.create({
        user: String(req.user.id),
        title: req.body.title || req.file.originalname,
        filename: req.file.originalname,
        storedName: req.file.filename,
        fileType: req.file.mimetype,
        filePath: req.file.path,
        group: resolvedGroupName || null,
        groupId: resolvedGroupId || null,
        groupName: resolvedGroupName || null,
        extractedText,
        summary,
      });

      return res.status(201).json({ message: 'Note uploaded successfully.', note });
    } catch (err) {
      return res.status(500).json({ error: err.message || 'Unable to upload note.' });
    }
  },
);

router.get('/', authMiddleware, async (req, res) => {
  try {
    const query = await getAccessibleNotesQuery(req.user.id);
    const notes = await Note.find(query).sort({ uploadedAt: -1 });
    return res.json(notes);
  } catch (err) {
    return res.status(500).json({ error: err.message || 'Unable to load notes.' });
  }
});

router.post('/chat', authMiddleware, async (req, res) => {
  try {
    const noteIds = [...new Set((req.body.noteIds || []).map(noteId => String(noteId).trim()).filter(Boolean))];
    const prompt = String(req.body.prompt || '').trim();

    if (!prompt) {
      return res.status(400).json({ error: 'Prompt is required.' });
    }

    if (noteIds.length === 0) {
      return res.status(400).json({ error: 'Select at least one note before chatting.' });
    }

    const accessibleQuery = await getAccessibleNotesQuery(req.user.id);
    const notes = await Note.find({
      _id: { $in: noteIds },
      ...accessibleQuery,
    }).sort({ uploadedAt: -1 });

    if (notes.length === 0) {
      return res.status(404).json({ error: 'No matching notes were found for this account.' });
    }

    const chatWithNotes = require('./ai-integration/chat-with-notes');
    const reply = await chatWithNotes({ notes, prompt });

    return res.status(200).json({
      reply,
      notesUsed: notes.map(note => ({
        id: String(note._id),
        title: note.title || note.filename,
      })),
    });
  } catch (err) {
    const statusCode = Number(err.statusCode) || 500;
    return res.status(statusCode).json({ error: err.message || 'Unable to chat with notes.' });
  }
});

router.get('/:id/download', authMiddleware, async (req, res) => {
  try {
    const accessibleQuery = await getAccessibleNotesQuery(req.user.id);
    const note = await Note.findOne({ _id: req.params.id, ...accessibleQuery });
    if (!note) return res.status(404).json({ error: 'Note not found.' });

    return res.download(note.filePath, note.filename);
  } catch (err) {
    return res.status(500).json({ error: err.message || 'Unable to download note.' });
  }
});

router.delete('/:id', authMiddleware, async (req, res) => {
  try {
    const note = await Note.findOneAndDelete({ _id: req.params.id, user: String(req.user.id) });
    if (!note) return res.status(404).json({ error: 'Note not found.' });

    fs.unlink(note.filePath, err => {
      if (err) console.error('File deletion error:', err);
    });

    return res.json({ message: 'Note deleted.' });
  } catch (err) {
    return res.status(500).json({ error: err.message || 'Unable to delete note.' });
  }
});

module.exports = router;
