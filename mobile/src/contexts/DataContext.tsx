import React, { createContext, useContext, useEffect, useMemo, useState, ReactNode } from 'react';
import type { AppEvent, Chat, FileItem, Group, Message } from '../types';
import { useAuth } from './AuthContext';
import { addGroupMembers, createGroup, fetchGroups, leaveGroup, removeGroupMember } from '../api/groups';
import { createEvent, deleteEvent, fetchEvents, updateEvent } from '../api/events';
import { deleteFileNote, fetchFiles, uploadFileNote } from '../api/files';
import { updateProfile } from '../api/profile';
import { createDirectChat, fetchChat, fetchChats, markChatRead, sendChatMessageRequest } from '../api/chats';

interface DataState {
  events: AppEvent[];
  chats: Chat[];
  groups: Group[];
  files: FileItem[];
  addEvent: (event: Omit<AppEvent, 'id'>) => void;
  editEvent: (event: AppEvent) => void;
  markEventDone: (eventId: string | number) => void;
  addChatMessage: (chatId: number, text: string, type?: 'direct' | 'group') => Promise<void>;
  addGroup: (group: Group) => void;
  updateGroup: (group: Group) => void;
  removeGroup: (groupId: number) => void;
  addMembersToGroup: (groupId: number, memberEmails: string[]) => Promise<void>;
  removeMemberFromGroup: (groupId: number, memberEmail: string) => Promise<void>;
  createChat: (chat: Omit<Chat, 'id'>) => Chat;
  createDirectMessage: (targetEmail: string) => Promise<Chat | null>;
  loadChat: (chatId: number, options?: { markRead?: boolean; type?: 'direct' | 'group' }) => Promise<void>;
  refreshChats: (type?: 'direct' | 'group') => Promise<void>;
  updateChat: (chat: Chat) => void;
  removeChat: (chatId: number) => void;
  updateProfileName: (displayName: string, avatarUrl?: string | null) => Promise<void>;
  addFile: (
    file: Omit<FileItem, 'id' | 'uploaded'> & {
      groupId?: string | number | null;
      groupName?: string | null;
      localFileUri?: string | null;
      localFileType?: string | null;
    },
  ) => Promise<void>;
  removeFile: (fileId: string | number) => void;
  reloadRemoteData: () => Promise<void>;
}

const DataContext = createContext<DataState>({
  events: [],
  chats: [],
  groups: [],
  files: [],
  addEvent: () => {},
  editEvent: () => {},
  markEventDone: () => {},
  addChatMessage: async () => {},
  addGroup: () => {},
  updateGroup: () => {},
  removeGroup: () => {},
  addMembersToGroup: async () => {},
  removeMemberFromGroup: async () => {},
  createChat: () => ({
    id: 0,
    name: '',
    isGroup: false,
    isStudyGroup: false,
    createdBy: '',
    members: [],
    color: '#7c5cfc',
    messages: [],
    lastMsg: '',
  }),
  createDirectMessage: async () => null,
  loadChat: async () => {},
  refreshChats: async () => {},
  updateChat: () => {},
  removeChat: () => {},
  updateProfileName: async () => {},
  addFile: async () => {},
  removeFile: () => {},
  reloadRemoteData: async () => {},
});

function formatDate(dateLike: string) {
  const date = new Date(dateLike);
  if (Number.isNaN(date.getTime())) return '';
  return date.toISOString().slice(0, 10);
}

function formatTime(dateLike: string) {
  const date = new Date(dateLike);
  if (Number.isNaN(date.getTime())) return '';
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

function mapEventFromApi(event: any): AppEvent {
  return {
    id: String(event._id),
    title: event.title || '',
    date: formatDate(event.startTime),
    startTime: formatTime(event.startTime),
    endTime: formatTime(event.endTime),
    type: event.eventType || 'study',
    for: event.subject || 'Me',
    description: event.description || '',
    location: event.location || '',
  };
}

function mapGroupFromApi(group: any): Group {
  return {
    id: group.GroupID,
    name: group.Name,
    createdBy: String(group.CreatedByUserId || ''),
    color: group.Color || '#7c5cfc',
    avatarUrl: group.AvatarUrl,
    members: (group.Members || []).map((member: any) => ({
      username: member.username || member.displayName || member.email || 'member',
      displayName: member.displayName || member.username,
      email: member.email,
      isCreator: Boolean(member.isCreator),
      color: member.color || '#5b8dee',
      avatarUrl: member.avatarUrl,
    })),
    events: (group.Events || []).map((event: any) => ({
      title: event.title || event.Title || '',
      date: event.date || event.Date || '',
      time: event.time || event.Time || '',
    })),
  };
}

function mapFileFromApi(note: any): FileItem {
  const uploadedAt = note.uploadedAt
    ? new Date(note.uploadedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
    : 'Today';
  const extension = String(note.filename || note.title || 'txt').split('.').pop() || 'txt';
  return {
    id: String(note._id),
    name: note.filename || note.title || 'note.txt',
    type: extension.toLowerCase(),
    size: 'Stored',
    group: note.groupName || note.GroupName || note.group || null,
    uploaded: uploadedAt,
    content: note.extractedText || note.summary || '',
    ownerId: String(note.user || note.UserID || ''),
  };
}

function formatChatTime(dateLike: string) {
  const date = new Date(dateLike);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
}

function mapChatFromApi(chat: any): Chat {
  const members = (chat.members || []).map((member: any) => member?.email || member?.username || '').filter(Boolean);
  const messages = (chat.messages || []).map((message: any) => ({
    id: Number(message.id || Date.now()),
    sender: message.senderDisplayName || message.sender || 'User',
    text: message.text || '',
    time: message.time || formatChatTime(message.createdAt),
    mine: Boolean(message.mine),
  }));

  return {
    id: Number(chat.id),
    name: chat.name || 'Chat',
    type: chat.type || (chat.isGroup ? 'group' : 'direct'),
    isGroup: Boolean(chat.isGroup),
    isStudyGroup: Boolean(chat.isGroup),
    createdBy: String(chat.createdBy || ''),
    members,
    color: chat.color || '#7c5cfc',
    messages,
    lastMsg: chat.lastMsg || '',
    unreadCount: Number(chat.unreadCount || 0),
  };
}

function parseTimeValue(value: any) {
  const parsed = new Date(String(value || '')).getTime();
  return Number.isFinite(parsed) ? parsed : 0;
}

function normalizeIncomingChats(rawChats: any[], currentUser?: { id: string; email: string } | null): Chat[] {
  const currentUserId = String(currentUser?.id || '').trim();
  const currentUserEmail = String(currentUser?.email || '').trim().toLowerCase();
  const deduped = new Map<string, any>();

  for (const rawChat of rawChats || []) {
    const chatType = String(rawChat?.type || '').toLowerCase();
    if (chatType !== 'direct') {
      const key = `chat:${String(rawChat?.id || rawChat?.ChatID || Math.random())}`;
      deduped.set(key, rawChat);
      continue;
    }

    const members = Array.isArray(rawChat?.members) ? rawChat.members : [];
    const otherMember = members.find((member: any) => {
      const memberUserId = String(member?.userId || '').trim();
      const memberEmail = String(member?.email || '').trim().toLowerCase();
      if (memberUserId && currentUserId && memberUserId === currentUserId) return false;
      if (memberEmail && currentUserEmail && memberEmail === currentUserEmail) return false;
      return true;
    }) || members[0] || {};

    const directKey =
      String(otherMember?.userId || '').trim() ||
      String(otherMember?.email || '').trim().toLowerCase() ||
      String(otherMember?.username || '').trim().toLowerCase() ||
      String(otherMember?.displayName || '').trim().toLowerCase() ||
      String(rawChat?.id || rawChat?.ChatID || '');

    const key = `direct:${directKey}`;
    const existing = deduped.get(key);
    if (!existing) {
      deduped.set(key, rawChat);
      continue;
    }

    const existingTime = parseTimeValue(existing?.updatedAt || existing?.UpdatedAt || existing?.createdAt || existing?.CreatedAt);
    const nextTime = parseTimeValue(rawChat?.updatedAt || rawChat?.UpdatedAt || rawChat?.createdAt || rawChat?.CreatedAt);
    if (nextTime >= existingTime) {
      deduped.set(key, rawChat);
    }
  }

  const chats = Array.from(deduped.values()).map(mapChatFromApi);
  chats.sort((a, b) => (Number(b.id) || 0) - (Number(a.id) || 0));
  return chats;
}

function mergeChatsPreservingLoadedMessages(previousChats: Chat[], incomingChats: Chat[]) {
  const previousById = new Map(previousChats.map(chat => [chat.id, chat]));
  return incomingChats.map(chat => {
    const previous = previousById.get(chat.id);
    if (!previous) return chat;
    return {
      ...chat,
      messages: chat.messages.length > 0 ? chat.messages : previous.messages,
      lastMsg: chat.lastMsg || previous.lastMsg,
    };
  });
}

function toEventPayload(event: Omit<AppEvent, 'id'> | AppEvent) {
  const start = new Date(`${event.date}T${event.startTime || '00:00'}:00`);
  const end = new Date(`${event.date}T${event.endTime || event.startTime || '00:00'}:00`);
  return {
    title: event.title,
    description: event.description,
    startTime: start.toISOString(),
    endTime: end.toISOString(),
    isAllDay: false,
    subject: event.for,
    location: event.location,
    eventType: event.type,
  };
}

export function DataProvider({ children }: { children: ReactNode }) {
  const { user, token } = useAuth();
  const [events, setEvents] = useState<AppEvent[]>([]);
  const [chats, setChats] = useState<Chat[]>([]);
  const [groups, setGroups] = useState<Group[]>([]);
  const [files, setFiles] = useState<FileItem[]>([]);

  const reloadRemoteData = async () => {
    if (!user || !token) {
      setEvents([]);
      setGroups([]);
      setFiles([]);
      setChats([]);
      return;
    }

    const [groupResult, eventResult, fileResult] = await Promise.all([
      fetchGroups({ userId: user.id, email: user.email }),
      fetchEvents(token),
      fetchFiles(token),
    ]);

    setGroups((groupResult.groups || []).map(mapGroupFromApi));
    const rawEvents = Array.isArray(eventResult) ? eventResult : eventResult?.events || [];
    setEvents(rawEvents.map(mapEventFromApi));
    setFiles((fileResult || []).map(mapFileFromApi));
    const identity = { userId: user.id, email: user.email };
    const chatResult = await fetchChats(identity);
    const normalizedChats = normalizeIncomingChats(chatResult.chats || [], user);
    setChats(prev => mergeChatsPreservingLoadedMessages(prev, normalizedChats));
  };

  useEffect(() => {
    reloadRemoteData().catch(err => {
      console.warn('Failed to load remote mobile data:', err);
    });
  }, [user, token]);

  const addEvent = (event: Omit<AppEvent, 'id'>) => {
    const tempId = `temp-event-${Date.now()}`;
    const tempEvent = { ...event, id: tempId };
    setEvents(prev => [...prev, tempEvent]);

    if (!token) return;

    createEvent(token, toEventPayload(event))
      .then(response => {
        setEvents(prev => prev.map(item => (item.id === tempId ? mapEventFromApi(response.event) : item)));
      })
      .catch(err => {
        console.warn('Unable to create event:', err);
        setEvents(prev => prev.filter(item => item.id !== tempId));
      });
  };

  const editEvent = (updatedEvent: AppEvent) => {
    const previousEvents = events;
    setEvents(prev => prev.map(event => (event.id === updatedEvent.id ? updatedEvent : event)));

    if (!token) return;

    updateEvent(token, updatedEvent.id, toEventPayload(updatedEvent)).catch(err => {
      console.warn('Unable to update event:', err);
      setEvents(previousEvents);
    });
  };

  const markEventDone = (eventId: string | number) => {
    const previousEvents = events;
    setEvents(prev => prev.filter(event => event.id !== eventId));

    if (!token) return;

    deleteEvent(token, eventId).catch(err => {
      console.warn('Unable to delete event:', err);
      setEvents(previousEvents);
    });
  };

  const addChatMessage = async (chatId: number, text: string, type: 'direct' | 'group' = 'direct') => {
    if (!user) throw new Error('Please sign in again.');

    const tempMessage: Message = {
      id: Date.now(),
      sender: user.displayName || 'You',
      text,
      time: formatChatTime(new Date().toISOString()),
      mine: true,
    };

    setChats(prev =>
      prev.map(chat =>
        chat.id !== chatId
          ? chat
          : {
              ...chat,
              messages: [...chat.messages, tempMessage],
              lastMsg: text,
            },
      ),
    );

    try {
      const identity = { userId: user.id, email: user.email };
      await sendChatMessageRequest(identity, chatId, text, type);
      await loadChat(chatId, { markRead: false, type });
    } catch (error) {
      setChats(prev =>
        prev.map(chat =>
          chat.id !== chatId
            ? chat
            : {
                ...chat,
                messages: chat.messages.filter(message => message.id !== tempMessage.id),
              },
        ),
      );
      throw error;
    }
  };

  const addGroup = (group: Group) => {
    setGroups(prev => [group, ...prev]);

    if (!user) return;

    createGroup({
      userId: user.id,
      email: user.email,
      name: group.name,
      color: group.color,
      avatarUrl: group.avatarUrl,
      memberEmails: group.members.map(member => member.email).filter(Boolean) as string[],
    })
      .then(response => {
        const nextGroup = mapGroupFromApi(response.group);
        setGroups(prev => prev.map(item => (item.id === group.id ? nextGroup : item)));
      })
      .catch(err => {
        console.warn('Unable to create group:', err);
      });
  };

  const updateGroup = (updatedGroup: Group) => {
    setGroups(prev => prev.map(group => (group.id === updatedGroup.id ? updatedGroup : group)));
  };

  const removeGroup = (groupId: number) => {
    const previousGroups = groups;
    setGroups(prev => prev.filter(group => group.id !== groupId));

    if (!user) return;

    leaveGroup(groupId, { userId: user.id, email: user.email }).catch(err => {
      console.warn('Unable to leave group:', err);
      setGroups(previousGroups);
    });
  };

  const addMembersToGroup = async (groupId: number, memberEmails: string[]) => {
    if (!user) throw new Error('Please sign in again.');
    const response = await addGroupMembers(groupId, { userId: user.id, memberEmails });
    const nextGroup = mapGroupFromApi(response.group);
    setGroups(prev => prev.map(group => (group.id === groupId ? nextGroup : group)));
  };

  const removeMemberFromGroup = async (groupId: number, memberEmail: string) => {
    if (!user) throw new Error('Please sign in again.');
    const response = await removeGroupMember(groupId, { userId: user.id, memberEmail });
    const nextGroup = mapGroupFromApi(response.group);
    setGroups(prev => prev.map(group => (group.id === groupId ? nextGroup : group)));
  };

  const createChat = (chat: Omit<Chat, 'id'>) => {
    const nextChat = { ...chat, id: Date.now() };
    setChats(prev => [nextChat, ...prev]);
    return nextChat;
  };

  const refreshChats = async (type?: 'direct' | 'group') => {
    if (!user) {
      return;
    }
    const identity = { userId: user.id, email: user.email };
    const response = await fetchChats(identity, type);
    const normalizedChats = normalizeIncomingChats(response.chats || [], user);
    setChats(prev => mergeChatsPreservingLoadedMessages(prev, normalizedChats));
  };

  const loadChat = async (chatId: number, options?: { markRead?: boolean; type?: 'direct' | 'group' }) => {
    if (!user) return;
    const identity = { userId: user.id, email: user.email };
    const response = await fetchChat(identity, chatId, options?.type);
    const nextChat = mapChatFromApi(response.chat);
    setChats(prev => {
      const hasChat = prev.some(chat => chat.id === nextChat.id);
      if (!hasChat) return [nextChat, ...prev];
      return prev.map(chat => (chat.id === nextChat.id ? nextChat : chat));
    });

    if (options?.markRead !== false) {
      await markChatRead(identity, chatId, options?.type);
    }
  };

  const createDirectMessage = async (targetEmail: string) => {
    if (!user) throw new Error('Please sign in again.');
    const identity = { userId: user.id, email: user.email };
    const response = await createDirectChat(identity, targetEmail);
    const nextChat = mapChatFromApi(response.chat);
    setChats(prev => {
      const existing = prev.find(chat => chat.id === nextChat.id);
      if (existing) return prev.map(chat => (chat.id === nextChat.id ? nextChat : chat));
      return [nextChat, ...prev];
    });
    return nextChat;
  };

  const updateChat = (updatedChat: Chat) => {
    setChats(prev => prev.map(chat => (chat.id === updatedChat.id ? updatedChat : chat)));
  };

  const removeChat = (chatId: number) => {
    setChats(prev => prev.filter(chat => chat.id !== chatId));
  };

  const updateProfileName = async (displayName: string, avatarUrl?: string | null) => {
    setGroups(prev =>
      prev.map(group => ({
        ...group,
        members: group.members.map(member =>
          member.email === user?.email || member.username === 'me' || member.username === 'you'
            ? { ...member, displayName, username: displayName }
            : member,
        ),
      })),
    );

    setChats(prev =>
      prev.map(chat => ({
        ...chat,
        members: chat.members.map(member => (member === 'me' || member === 'you' ? displayName : member)),
        messages: chat.messages.map(message =>
          message.sender === 'me' || message.sender === 'you'
            ? { ...message, sender: displayName }
            : message,
        ),
      })),
    );

    if (!user) return;

    await updateProfile({
      userId: user.id,
      email: user.email,
      displayName,
      avatarUrl: avatarUrl ?? user.avatarUrl ?? '',
      avatarColor: user.avatarColor,
    }).catch(err => {
      console.warn('Unable to update profile:', err);
      throw err;
    });
  };

  const addFile = async (
    file: Omit<FileItem, 'id' | 'uploaded'> & {
      groupId?: string | number | null;
      groupName?: string | null;
      localFileUri?: string | null;
      localFileType?: string | null;
    },
  ) => {
    const tempId = `temp-file-${Date.now()}`;
    const tempFile = { ...file, id: tempId, uploaded: 'Today' };
    setFiles(prev => [tempFile, ...prev]);

    if (!token) {
      setFiles(prev => prev.filter(item => item.id !== tempId));
      throw new Error('Please sign in again before uploading.');
    }

    try {
      const response = await uploadFileNote(token, {
        title: file.name,
        filename: file.name,
        group: file.group,
        groupId: file.groupId,
        groupName: file.groupName || file.group || null,
        content: file.content,
        localFileUri: file.localFileUri || null,
        localFileType: file.localFileType || null,
      });
      setFiles(prev => prev.map(item => (item.id === tempId ? mapFileFromApi(response.note) : item)));
      await reloadRemoteData();
    } catch (err) {
      console.warn('Unable to upload file:', err);
      setFiles(prev => prev.filter(item => item.id !== tempId));
      throw err;
    }
  };

  const removeFile = (fileId: string | number) => {
    const previousFiles = files;
    setFiles(prev => prev.filter(file => file.id !== fileId));

    if (!token) return;

    deleteFileNote(token, fileId).catch(err => {
      console.warn('Unable to delete file:', err);
      setFiles(previousFiles);
    });
  };

  const value = useMemo(
    () => ({
      events,
      chats,
      groups,
      files,
      addEvent,
      editEvent,
      markEventDone,
      addChatMessage,
      addGroup,
      updateGroup,
      removeGroup,
      addMembersToGroup,
      removeMemberFromGroup,
      createChat,
      createDirectMessage,
      loadChat,
      refreshChats,
      updateChat,
      removeChat,
      updateProfileName,
      addFile,
      removeFile,
      reloadRemoteData,
    }),
    [events, chats, groups, files, user, token],
  );

  return <DataContext.Provider value={value}>{children}</DataContext.Provider>;
}

export function useData() {
  return useContext(DataContext);
}
