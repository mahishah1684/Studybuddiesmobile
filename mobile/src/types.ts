export interface Message {
  id: number;
  sender: string;
  text: string;
  time: string;
  mine: boolean;
}

export interface Chat {
  id: number;
  name: string;
  type?: 'direct' | 'group';
  isGroup: boolean;
  isStudyGroup: boolean;
  createdBy: string;
  members: string[];
  color: string;
  messages: Message[];
  lastMsg: string;
  unreadCount?: number;
}

export interface Member {
  username: string;
  displayName?: string;
  email?: string;
  isCreator?: boolean;
  color: string;
  avatarUrl?: string;
}

export interface Group {
  id: number;
  name: string;
  createdBy: string;
  color: string;
  avatarUrl?: string;
  members: Member[];
  events: { title: string; date: string; time: string }[];
}

export interface FileItem {
  id: string | number;
  name: string;
  type: string;
  size: string;
  group: string | null;
  uploaded: string;
  content?: string;
  ownerId?: string;
}

export interface Notification {
  id: number;
  text: string;
  time: string;
  type: string;
}

export interface AppEvent {
  id: string | number;
  title: string;
  date: string;
  startTime: string;
  endTime: string;
  type: string;
  for: string;
  description: string;
  location: string;
  groupId?: string | number | null;
  groupName?: string | null;
}

export interface UserProfile {
  id: string;
  email: string;
  displayName: string;
  avatarUrl?: string | null;
  avatarColor: string;
}
