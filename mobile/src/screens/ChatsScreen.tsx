import { useEffect, useMemo, useState } from 'react';
import { Modal, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import AppBackground from '../components/AppBackground';
import MobileHeader from '../components/MobileHeader';
import { useData } from '../contexts/DataContext';
import { useAuth } from '../contexts/AuthContext';
import { searchChatUsers, type ChatSearchUser } from '../api/chats';

export default function ChatsScreen() {
  const { user } = useAuth();
  const { chats, addChatMessage, createDirectMessage, loadChat, refreshChats } = useData();
  const [activeChatId, setActiveChatId] = useState<number | null>(null);
  const [messageInput, setMessageInput] = useState('');
  const [showNew, setShowNew] = useState(false);
  const [newEmail, setNewEmail] = useState('');
  const [chatError, setChatError] = useState('');
  const [userSuggestions, setUserSuggestions] = useState<ChatSearchUser[]>([]);
  const [searchingUsers, setSearchingUsers] = useState(false);

  const directChats = useMemo(() => chats.filter(chat => !chat.isGroup), [chats]);

  const activeChat = useMemo(
    () => directChats.find(chat => chat.id === activeChatId) ?? directChats[0] ?? null,
    [activeChatId, directChats],
  );

  useEffect(() => {
    if (!directChats.some(chat => chat.id === activeChatId)) {
      setActiveChatId(directChats[0]?.id ?? null);
    }
  }, [directChats, activeChatId]);

  useEffect(() => {
    if (!activeChatId) return;
    loadChat(activeChatId, { type: 'direct' }).catch(error => {
      setChatError(error instanceof Error ? error.message : 'Unable to load chat.');
    });
  }, [activeChatId]);

  useEffect(() => {
    let isMounted = true;

    const runRefresh = async () => {
      try {
        await refreshChats('direct');
        if (activeChatId) {
          await loadChat(activeChatId, { markRead: false, type: 'direct' });
        }
        setChatError('');
      } catch (error) {
        if (!isMounted) return;
        setChatError(error instanceof Error ? error.message : 'Unable to refresh chats.');
      }
    };

    void runRefresh();
    const intervalId = setInterval(() => {
      void runRefresh();
    }, 5000);

    return () => {
      isMounted = false;
      clearInterval(intervalId);
    };
  }, [activeChatId]);

  const sendMessage = async () => {
    if (!activeChat || !messageInput.trim()) return;

    try {
      setChatError('');
      const payload = messageInput.trim();
      setMessageInput('');
      await addChatMessage(activeChat.id, payload, 'direct');
    } catch (error) {
      setChatError(error instanceof Error ? error.message : 'Unable to send message.');
    }
  };

  const searchUsersByEmail = async (query: string) => {
    const clean = query.trim();
    if (!clean) {
      setUserSuggestions([]);
      return;
    }

    try {
      setSearchingUsers(true);
      const response = await searchChatUsers(clean, user?.id);
      setUserSuggestions(response.users || []);
    } catch (error) {
      setUserSuggestions([]);
      setChatError(error instanceof Error ? error.message : 'Unable to search users.');
    } finally {
      setSearchingUsers(false);
    }
  };

  const createDirectChat = async () => {
    const email = newEmail.trim().toLowerCase();
    const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

    if (!emailPattern.test(email)) {
      setChatError('Enter a full valid email address.');
      return;
    }

    if (email === user?.email?.toLowerCase()) {
      setChatError('You cannot message yourself.');
      return;
    }

    const existing = directChats.find(chat =>
      chat.members.some(member => String(member).trim().toLowerCase() === email),
    );

    if (existing) {
      setActiveChatId(existing.id);
      setShowNew(false);
      setNewEmail('');
      setUserSuggestions([]);
      setChatError('');
      return;
    }

    try {
      setChatError('');
      const nextChat = await createDirectMessage(email);
      if (nextChat) {
        setActiveChatId(nextChat.id);
      }
      setShowNew(false);
      setNewEmail('');
      setUserSuggestions([]);
    } catch (error) {
      setChatError(error instanceof Error ? error.message : 'Unable to start direct message.');
    }
  };

  return (
    <AppBackground>
      <View style={styles.container}>
        <MobileHeader
          title="Messages"
          rightContent={
            <TouchableOpacity style={styles.plusButton} activeOpacity={0.85} onPress={() => setShowNew(true)}>
              <Text style={styles.plusText}>+</Text>
            </TouchableOpacity>
          }
        />

        <ScrollView contentContainerStyle={styles.content}>
          <View style={styles.chatTabs}>
            <View style={[styles.chatTab, styles.chatTabActive]}>
              <Text style={[styles.chatTabText, styles.chatTabTextActive]}>Direct Messages</Text>
            </View>
          </View>

          {chatError ? <Text style={styles.errorText}>{chatError}</Text> : null}

          {directChats.map(chat => (
            <TouchableOpacity
              key={`direct-${chat.id}`}
              style={[styles.chatRow, activeChat?.id === chat.id && styles.chatRowActive]}
              onPress={() => setActiveChatId(chat.id)}
              activeOpacity={0.85}
            >
              <View style={[styles.avatar, { backgroundColor: chat.color }]}> 
                <Text style={styles.avatarText}>{chat.name.charAt(0).toUpperCase()}</Text>
              </View>
              <View style={styles.chatMain}>
                <Text style={styles.chatName}>{chat.name}</Text>
                <Text style={styles.chatPreview} numberOfLines={1}>
                  {chat.lastMsg || 'No messages yet'}
                </Text>
              </View>
            </TouchableOpacity>
          ))}

          {activeChat ? (
            <View style={styles.chatPanel}>
              <Text style={styles.activeTitle}>{activeChat.name}</Text>
              <Text style={styles.activeSubtitle}>Direct message</Text>

              {activeChat.messages.map((message, index) => (
                <View key={`${message.id}-${index}`} style={[styles.bubbleWrap, message.mine && styles.bubbleWrapMine]}>
                  {!message.mine && <Text style={styles.senderLabel}>@{message.sender}</Text>}
                  <View style={[styles.bubble, message.mine ? styles.myBubble : styles.otherBubble]}>
                    <Text style={styles.bubbleText}>{message.text}</Text>
                  </View>
                  <Text style={styles.timeLabel}>{message.time}</Text>
                </View>
              ))}
            </View>
          ) : (
            <View style={styles.emptyPanel}>
              <Text style={styles.emptyTitle}>No direct messages yet</Text>
              <Text style={styles.emptySubtitle}>Tap + to start an individual DM by email.</Text>
            </View>
          )}
        </ScrollView>

        <View style={styles.inputBar}>
          <TextInput
            style={styles.input}
            placeholder="Type a message..."
            placeholderTextColor="#66709a"
            value={messageInput}
            onChangeText={setMessageInput}
            onSubmitEditing={sendMessage}
          />
          <TouchableOpacity style={styles.sendButton} activeOpacity={0.85} onPress={() => { void sendMessage(); }}>
            <Text style={styles.sendButtonText}>➤</Text>
          </TouchableOpacity>
        </View>

        <Modal visible={showNew} transparent animationType="fade">
          <TouchableOpacity style={styles.modalOverlay} activeOpacity={1} onPress={() => setShowNew(false)}>
            <TouchableOpacity activeOpacity={1} style={styles.modalCard}>
              <Text style={styles.modalTitle}>New Message</Text>
              <Text style={styles.modalLabel}>ADD BY EMAIL</Text>
              <TextInput
                style={styles.modalInput}
                value={newEmail}
                onChangeText={value => {
                  setNewEmail(value);
                  setChatError('');
                  void searchUsersByEmail(value);
                }}
                placeholder="Type email"
                placeholderTextColor="#8b92bc"
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="email-address"
              />

              {searchingUsers ? <Text style={styles.searchingText}>Searching server...</Text> : null}

              {(userSuggestions || []).slice(0, 6).map(candidate => (
                <TouchableOpacity
                  key={`${candidate.id}-${candidate.email}`}
                  style={styles.suggestionRow}
                  activeOpacity={0.85}
                  onPress={() => {
                    setNewEmail(candidate.email);
                    setUserSuggestions([]);
                  }}
                >
                  <Text style={styles.suggestionName}>{candidate.displayName || candidate.username}</Text>
                  <Text style={styles.suggestionEmail}>{candidate.email}</Text>
                </TouchableOpacity>
              ))}

              <View style={styles.modalActions}>
                <TouchableOpacity style={styles.modalGhostButton} activeOpacity={0.85} onPress={() => setShowNew(false)}>
                  <Text style={styles.modalGhostText}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.modalButton} activeOpacity={0.85} onPress={() => { void createDirectChat(); }}>
                  <Text style={styles.modalButtonText}>Start DM</Text>
                </TouchableOpacity>
              </View>
            </TouchableOpacity>
          </TouchableOpacity>
        </Modal>
      </View>
    </AppBackground>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { paddingHorizontal: 12, paddingBottom: 120 },
  plusButton: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#7a74f7',
    alignItems: 'center',
    justifyContent: 'center',
  },
  plusText: { color: '#fff', fontSize: 20, marginTop: -1 },
  chatTabs: { flexDirection: 'row', marginTop: 10, marginBottom: 10 },
  chatTab: {
    flex: 1,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#2d3262',
    paddingVertical: 10,
    alignItems: 'center',
    backgroundColor: '#11142d',
  },
  chatTabActive: { backgroundColor: '#27295a' },
  chatTabText: { color: '#8d94bf', fontWeight: '700' },
  chatTabTextActive: { color: '#e0e2f5' },
  errorText: { color: '#ff7d99', marginBottom: 8 },
  chatRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#1f2450',
    padding: 10,
    marginBottom: 8,
    backgroundColor: 'rgba(17, 19, 41, 0.9)',
  },
  chatRowActive: { borderColor: '#6f68f8' },
  avatar: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { color: '#fff', fontWeight: '700' },
  chatMain: { marginLeft: 10, flex: 1 },
  chatName: { color: '#dfe2f4', fontWeight: '700' },
  chatPreview: { color: '#7f89b2', marginTop: 2 },
  chatPanel: {
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#1f2450',
    backgroundColor: 'rgba(16, 18, 39, 0.92)',
    marginTop: 10,
    padding: 12,
  },
  activeTitle: { color: '#fff', fontSize: 16, fontWeight: '700' },
  activeSubtitle: { color: '#8f94be', marginTop: 2, marginBottom: 10 },
  bubbleWrap: { marginBottom: 8, alignSelf: 'flex-start', maxWidth: '86%' },
  bubbleWrapMine: { alignSelf: 'flex-end' },
  senderLabel: { color: '#8f94be', marginBottom: 3, fontSize: 12 },
  bubble: { borderRadius: 12, paddingHorizontal: 10, paddingVertical: 8 },
  myBubble: { backgroundColor: '#6f68f8' },
  otherBubble: { backgroundColor: '#23284f' },
  bubbleText: { color: '#fff' },
  timeLabel: { color: '#7f89b2', fontSize: 11, marginTop: 2 },
  emptyPanel: {
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#1f2450',
    backgroundColor: 'rgba(16, 18, 39, 0.92)',
    marginTop: 10,
    padding: 14,
  },
  emptyTitle: { color: '#dfe2f4', fontWeight: '700' },
  emptySubtitle: { color: '#7f89b2', marginTop: 4 },
  inputBar: {
    position: 'absolute',
    left: 12,
    right: 12,
    bottom: 10,
    flexDirection: 'row',
    gap: 10,
    alignItems: 'center',
  },
  input: {
    flex: 1,
    borderWidth: 1,
    borderColor: '#2d3262',
    borderRadius: 12,
    backgroundColor: '#151a37',
    color: '#fff',
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  sendButton: {
    width: 46,
    height: 46,
    borderRadius: 12,
    backgroundColor: '#7a74f7',
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendButtonText: { color: '#fff', fontSize: 18, marginTop: -1 },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(2,4,14,0.72)',
    justifyContent: 'center',
    padding: 18,
  },
  modalCard: {
    backgroundColor: '#121126',
    borderRadius: 20,
    padding: 16,
    borderWidth: 1,
    borderColor: '#2b2e5f',
  },
  modalTitle: { color: '#fff', fontSize: 24, fontWeight: '800', marginBottom: 14 },
  modalLabel: { color: '#7f88b8', fontWeight: '800', marginBottom: 8 },
  modalInput: {
    borderWidth: 1,
    borderColor: '#2f3564',
    borderRadius: 12,
    backgroundColor: '#181833',
    color: '#fff',
    paddingHorizontal: 12,
    paddingVertical: 12,
    marginBottom: 10,
  },
  searchingText: { color: '#8f94be', marginBottom: 8 },
  suggestionRow: {
    borderWidth: 1,
    borderColor: '#2a2f5d',
    borderRadius: 10,
    paddingVertical: 8,
    paddingHorizontal: 10,
    marginBottom: 6,
    backgroundColor: '#141735',
  },
  suggestionName: { color: '#dfe2f4', fontWeight: '700' },
  suggestionEmail: { color: '#8f94be', marginTop: 2, fontSize: 12 },
  modalActions: { flexDirection: 'row', gap: 10, marginTop: 10 },
  modalButton: {
    flex: 1,
    borderRadius: 14,
    backgroundColor: '#7a74f7',
    paddingVertical: 12,
    alignItems: 'center',
  },
  modalButtonText: { color: '#fff', fontWeight: '700' },
  modalGhostButton: {
    flex: 1,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#313566',
    paddingVertical: 12,
    alignItems: 'center',
  },
  modalGhostText: { color: '#c8cdee', fontWeight: '700' },
});
