import { useMemo, useState } from 'react';
import {
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import AppBackground from '../components/AppBackground';
import MobileHeader from '../components/MobileHeader';
import { useData } from '../contexts/DataContext';
import type { AppEvent } from '../types';

const DAYS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];
const EVENT_TYPES = ['group', 'study', 'exam', 'deadline', 'assignment'] as const;
const TYPE_COLOR: Record<string, string> = {
  group: '#a78bfa',
  study: '#2dd4d4',
  exam: '#e05c7a',
  deadline: '#f0a050',
  assignment: '#f0a050',
};
const TYPE_ICON: Record<string, string> = {
  group: '◈',
  study: '◎',
  exam: '⚠',
  deadline: '⏱',
  assignment: '⌛',
};

type TimeParts = { hour: string; minute: string; period: 'AM' | 'PM' };
type DateParts = { month: string; day: string; year: string };

type EventForm = {
  title: string;
  type: string;
  for: string;
  description: string;
  location: string;
  groupId: string | number | null;
  groupName: string | null;
  dateParts: DateParts;
  startTimeParts: TimeParts;
  endTimeParts: TimeParts;
};

function pad2(value: string) {
  return String(value || '').replace(/\D/g, '').slice(0, 2);
}

function pad4(value: string) {
  return String(value || '').replace(/\D/g, '').slice(0, 4);
}

function formatTime(time: string) {
  if (!time) return '';
  const [hoursRaw, minutesRaw] = time.split(':');
  const hours = Number(hoursRaw);
  const minutes = Number(minutesRaw);
  if (!Number.isFinite(hours) || !Number.isFinite(minutes)) return '';
  const suffix = hours >= 12 ? 'PM' : 'AM';
  const displayHour = hours % 12 || 12;
  return `${displayHour}:${String(minutes).padStart(2, '0')} ${suffix}`;
}

function toMinutes(time: string) {
  const [hourRaw, minuteRaw] = String(time || '').split(':');
  const hour = Number(hourRaw);
  const minute = Number(minuteRaw);
  if (!Number.isFinite(hour) || !Number.isFinite(minute)) return null;
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return null;
  return hour * 60 + minute;
}

function parseDateParts(value: string): DateParts {
  const [year = '', month = '', day = ''] = String(value || '').split('-');
  return {
    month: pad2(month),
    day: pad2(day),
    year: pad4(year),
  };
}

function parseTimeParts(value: string): TimeParts {
  const [hourRaw = '', minuteRaw = ''] = String(value || '').split(':');
  const hour24 = Number(hourRaw);
  if (!Number.isFinite(hour24)) {
    return { hour: '', minute: '', period: 'AM' };
  }

  const minute = pad2(minuteRaw);
  const period: 'AM' | 'PM' = hour24 >= 12 ? 'PM' : 'AM';
  const hour12 = hour24 % 12 || 12;

  return {
    hour: String(hour12).padStart(2, '0'),
    minute,
    period,
  };
}

function toIsoDate(parts: DateParts) {
  const month = Number(parts.month);
  const day = Number(parts.day);
  const year = Number(parts.year);

  if (!Number.isFinite(month) || !Number.isFinite(day) || !Number.isFinite(year)) return '';
  if (year < 1970 || year > 3000) return '';
  if (month < 1 || month > 12) return '';
  if (day < 1 || day > 31) return '';

  const candidate = new Date(Date.UTC(year, month - 1, day));
  if (
    candidate.getUTCFullYear() !== year ||
    candidate.getUTCMonth() + 1 !== month ||
    candidate.getUTCDate() !== day
  ) {
    return '';
  }

  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function toHHMM(parts: TimeParts) {
  const hour12 = Number(parts.hour);
  const minute = Number(parts.minute);
  if (!Number.isFinite(hour12) || !Number.isFinite(minute)) return '';
  if (hour12 < 1 || hour12 > 12 || minute < 0 || minute > 59) return '';

  let hour24 = hour12 % 12;
  if (parts.period === 'PM') {
    hour24 += 12;
  }

  return `${String(hour24).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

function emptyForm(): EventForm {
  return {
    title: '',
    type: 'study',
    for: 'Me',
    description: '',
    location: '',
    groupId: null,
    groupName: null,
    dateParts: { month: '', day: '', year: '' },
    startTimeParts: { hour: '', minute: '', period: 'AM' },
    endTimeParts: { hour: '', minute: '', period: 'AM' },
  };
}

export default function CalendarScreen() {
  const { events, groups, addEvent, editEvent, markEventDone } = useData();
  const today = new Date();
  const todayStr = today.toISOString().slice(0, 10);
  const [monthOffset, setMonthOffset] = useState(0);
  const [selected, setSelected] = useState<AppEvent | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [editMode, setEditMode] = useState(false);
  const [showForDropdown, setShowForDropdown] = useState(false);
  const [formError, setFormError] = useState('');
  const [form, setForm] = useState<EventForm>(emptyForm());

  const current = useMemo(() => {
    const date = new Date(today.getFullYear(), today.getMonth() + monthOffset, 1);
    return {
      month: date.getMonth(),
      year: date.getFullYear(),
      firstDay: date.getDay(),
      daysInMonth: new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate(),
    };
  }, [monthOffset, today]);

  const cells = Array.from({ length: 35 }, (_, index) => {
    const dateNumber = index - current.firstDay + 1;
    return dateNumber > 0 && dateNumber <= current.daysInMonth ? dateNumber : null;
  });

  const dayStr = (day: number) =>
    `${current.year}-${String(current.month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;

  const eventMap = new Map<number, AppEvent[]>();
  events.forEach(event => {
    const eventDate = new Date(`${event.date}T00:00:00`);
    if (Number.isNaN(eventDate.getTime())) return;

    if (eventDate.getMonth() === current.month && eventDate.getFullYear() === current.year) {
      const day = eventDate.getDate();
      eventMap.set(day, [...(eventMap.get(day) || []), event]);
    }

    // Overnight event: end time is "earlier" than start time, so show it on next day too.
    const startMinutes = toMinutes(event.startTime);
    const endMinutes = toMinutes(event.endTime);
    const spansNextDay = startMinutes !== null && endMinutes !== null && endMinutes <= startMinutes;

    if (spansNextDay) {
      const nextDayDate = new Date(eventDate);
      nextDayDate.setDate(eventDate.getDate() + 1);
      if (nextDayDate.getMonth() === current.month && nextDayDate.getFullYear() === current.year) {
        const nextDay = nextDayDate.getDate();
        eventMap.set(nextDay, [...(eventMap.get(nextDay) || []), event]);
      }
    }
  });

  const applyForOption = (option: string) => {
    const pickedGroup = groups.find(group => group.name === option);
    setForm(prev => ({
      ...prev,
      for: option,
      groupId: pickedGroup ? pickedGroup.id : null,
      groupName: pickedGroup ? pickedGroup.name : null,
    }));
  };

  const openCreate = (day?: number) => {
    const nextDate = day ? dayStr(day) : '';
    if (nextDate && nextDate < todayStr) return;

    const initial = emptyForm();
    if (nextDate) {
      initial.dateParts = parseDateParts(nextDate);
    }

    setForm(initial);
    setEditMode(false);
    setSelected(null);
    setShowForDropdown(false);
    setFormError('');
    setShowCreate(true);
  };

  const openEdit = (event: AppEvent) => {
    setForm({
      title: event.title,
      type: event.type,
      for: event.for,
      description: event.description,
      location: event.location,
      groupId: event.groupId ?? null,
      groupName: event.groupName ?? null,
      dateParts: parseDateParts(event.date),
      startTimeParts: parseTimeParts(event.startTime),
      endTimeParts: event.endTime ? parseTimeParts(event.endTime) : { hour: '', minute: '', period: 'AM' },
    });

    setEditMode(true);
    setSelected(event);
    setShowForDropdown(false);
    setFormError('');
    setShowCreate(true);
  };

  const handleSave = () => {
    const date = toIsoDate(form.dateParts);
    const startTime = toHHMM(form.startTimeParts);
    const endTime = form.endTimeParts.hour || form.endTimeParts.minute ? toHHMM(form.endTimeParts) : '';

    if (!form.title.trim()) {
      setFormError('Title is required.');
      return;
    }
    if (!date) {
      setFormError('Enter a valid date.');
      return;
    }
    if (!startTime) {
      setFormError('Enter a valid start time.');
      return;
    }
    // End time earlier than start time is treated as next-day end.

    const selectedGroup = groups.find(group => group.name === form.for);
    const payload = {
      title: form.title.trim(),
      date,
      startTime,
      endTime,
      type: form.type,
      for: selectedGroup ? selectedGroup.name : 'Me',
      description: form.description.trim(),
      location: form.location.trim(),
      groupId: selectedGroup ? selectedGroup.id : null,
      groupName: selectedGroup ? selectedGroup.name : null,
    };

    if (editMode && selected) {
      editEvent({ ...payload, id: selected.id });
    } else {
      addEvent(payload);
    }

    setShowCreate(false);
    setSelected(null);
    setFormError('');
  };

  const forOptions = ['Me', ...groups.map(group => group.name)];

  return (
    <AppBackground>
      <View style={styles.container}>
        <MobileHeader title="Calendar" />
        <ScrollView contentContainerStyle={styles.content}>
          <View style={styles.monthBar}>
            <TouchableOpacity style={styles.arrowButton} onPress={() => setMonthOffset(value => value - 1)}>
              <Text style={styles.arrowText}>‹</Text>
            </TouchableOpacity>
            <Text style={styles.monthLabel}>{MONTHS[current.month]} {current.year}</Text>
            <TouchableOpacity style={styles.arrowButton} onPress={() => setMonthOffset(value => value + 1)}>
              <Text style={styles.arrowText}>›</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.calendarCard}>
            <View style={styles.daysRow}>
              {DAYS.map(day => (
                <Text key={day} style={styles.dayHeader}>{day}</Text>
              ))}
            </View>
            <View style={styles.grid}>
              {cells.map((cell, index) => {
                const cellEvents = cell ? eventMap.get(cell) || [] : [];
                const currentDayStr = cell ? dayStr(cell) : '';
                const isPast = cell ? currentDayStr < todayStr : false;
                const isToday =
                  cell === today.getDate() &&
                  current.month === today.getMonth() &&
                  current.year === today.getFullYear();

                return (
                  <TouchableOpacity
                    key={`${cell}-${index}`}
                    style={[styles.cell, cell === null && styles.emptyCell, isPast && styles.pastCell]}
                    activeOpacity={0.85}
                    disabled={cell === null}
                    onPress={() => (cell ? openCreate(cell) : undefined)}
                  >
                    {cell ? (
                      <>
                        <View style={[styles.dayChip, isToday && styles.todayChip]}>
                          <Text style={[styles.dayNumber, isToday && styles.todayNumber]}>{cell}</Text>
                        </View>
                        {cellEvents.slice(0, 3).map(event => (
                          <TouchableOpacity
                            key={event.id}
                            style={styles.eventChip}
                            activeOpacity={0.85}
                            onPress={evt => {
                              evt.stopPropagation?.();
                              setSelected(event);
                            }}
                          >
                            <Text style={[styles.eventTypeTiny, { color: TYPE_COLOR[event.type] || '#78dce4' }]}>
                              {TYPE_ICON[event.type] || '◉'}
                            </Text>
                            <Text style={styles.eventChipText} numberOfLines={1}>
                              {formatTime(event.startTime)} {event.title}
                            </Text>
                          </TouchableOpacity>
                        ))}
                        {cellEvents.length > 3 ? (
                          <Text style={styles.moreEventsText}>+{cellEvents.length - 3} more</Text>
                        ) : null}
                      </>
                    ) : null}
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>

          <TouchableOpacity style={styles.floatingButton} activeOpacity={0.85} onPress={() => openCreate()}>
            <Text style={styles.floatingButtonText}>+</Text>
          </TouchableOpacity>
        </ScrollView>

        <Modal visible={showCreate} transparent animationType="fade">
          <TouchableOpacity style={styles.modalOverlay} activeOpacity={1} onPress={() => setShowCreate(false)}>
            <TouchableOpacity activeOpacity={1} style={styles.modalCard}>
              <ScrollView
                style={styles.modalScroll}
                contentContainerStyle={styles.modalScrollContent}
                showsVerticalScrollIndicator={false}
              >
              <Text style={styles.modalTitle}>{editMode ? 'Edit Event' : 'Create Event'}</Text>

              <Text style={styles.fieldLabel}>TITLE *</Text>
              <TextInput
                style={styles.input}
                placeholder="Event title"
                placeholderTextColor="#6d7397"
                value={form.title}
                onChangeText={value => setForm(prev => ({ ...prev, title: value }))}
              />

              <Text style={styles.fieldLabel}>TYPE</Text>
              <View style={styles.typeIconsRow}>
                {EVENT_TYPES.map(type => (
                  <TouchableOpacity
                    key={type}
                    style={[styles.typeIconButton, form.type === type && styles.typeIconButtonActive]}
                    onPress={() => setForm(prev => ({ ...prev, type }))}
                    activeOpacity={0.85}
                  >
                    <Text style={[styles.typeIconText, form.type === type && { color: TYPE_COLOR[type] }]}>
                      {TYPE_ICON[type]}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              <View style={styles.rowTwoCol}>
                <View style={styles.col}>
                  <Text style={styles.fieldLabel}>DATE *</Text>
                  <View style={styles.segmentField}>
                    <TextInput
                      style={styles.segmentInput}
                      value={form.dateParts.month}
                      keyboardType="number-pad"
                      maxLength={2}
                      placeholder="mm"
                      placeholderTextColor="#6d7397"
                      onChangeText={value =>
                        setForm(prev => ({ ...prev, dateParts: { ...prev.dateParts, month: pad2(value) } }))
                      }
                    />
                    <Text style={styles.segmentSlash}>/</Text>
                    <TextInput
                      style={styles.segmentInput}
                      value={form.dateParts.day}
                      keyboardType="number-pad"
                      maxLength={2}
                      placeholder="dd"
                      placeholderTextColor="#6d7397"
                      onChangeText={value =>
                        setForm(prev => ({ ...prev, dateParts: { ...prev.dateParts, day: pad2(value) } }))
                      }
                    />
                    <Text style={styles.segmentSlash}>/</Text>
                    <TextInput
                      style={[styles.segmentInput, styles.segmentYearInput]}
                      value={form.dateParts.year}
                      keyboardType="number-pad"
                      maxLength={4}
                      placeholder="yyyy"
                      placeholderTextColor="#6d7397"
                      onChangeText={value =>
                        setForm(prev => ({ ...prev, dateParts: { ...prev.dateParts, year: pad4(value) } }))
                      }
                    />
                  </View>
                </View>

                <View style={styles.col}>
                  <Text style={styles.fieldLabel}>FOR</Text>
                  <TouchableOpacity
                    style={styles.dropdownField}
                    activeOpacity={0.85}
                    onPress={() => setShowForDropdown(value => !value)}
                  >
                    <Text style={styles.dropdownText}>{form.for || 'Me'}</Text>
                    <Text style={styles.dropdownCaret}>⌄</Text>
                  </TouchableOpacity>
                  {showForDropdown ? (
                    <View style={styles.dropdownMenu}>
                      {forOptions.map(option => (
                        <TouchableOpacity
                          key={option}
                          style={[styles.dropdownOption, form.for === option && styles.dropdownOptionActive]}
                          onPress={() => {
                            applyForOption(option);
                            setShowForDropdown(false);
                          }}
                          activeOpacity={0.85}
                        >
                          <Text style={styles.dropdownOptionText}>{option}</Text>
                        </TouchableOpacity>
                      ))}
                    </View>
                  ) : null}
                </View>
              </View>

              <View style={styles.rowTwoCol}>
                <View style={styles.col}>
                  <Text style={styles.fieldLabel}>START TIME *</Text>
                  <View style={styles.segmentField}>
                    <TextInput
                      style={styles.segmentInput}
                      value={form.startTimeParts.hour}
                      keyboardType="number-pad"
                      maxLength={2}
                      placeholder="hh"
                      placeholderTextColor="#6d7397"
                      onChangeText={value =>
                        setForm(prev => ({
                          ...prev,
                          startTimeParts: { ...prev.startTimeParts, hour: pad2(value) },
                        }))
                      }
                    />
                    <Text style={styles.segmentSlash}>:</Text>
                    <TextInput
                      style={styles.segmentInput}
                      value={form.startTimeParts.minute}
                      keyboardType="number-pad"
                      maxLength={2}
                      placeholder="mm"
                      placeholderTextColor="#6d7397"
                      onChangeText={value =>
                        setForm(prev => ({
                          ...prev,
                          startTimeParts: { ...prev.startTimeParts, minute: pad2(value) },
                        }))
                      }
                    />
                    <View style={styles.periodWrap}>
                      {(['AM', 'PM'] as const).map(period => (
                        <TouchableOpacity
                          key={period}
                          style={[
                            styles.periodButton,
                            form.startTimeParts.period === period && styles.periodButtonActive,
                          ]}
                          onPress={() =>
                            setForm(prev => ({
                              ...prev,
                              startTimeParts: { ...prev.startTimeParts, period },
                            }))
                          }
                          activeOpacity={0.85}
                        >
                          <Text
                            style={[
                              styles.periodButtonText,
                              form.startTimeParts.period === period && styles.periodButtonTextActive,
                            ]}
                          >
                            {period}
                          </Text>
                        </TouchableOpacity>
                      ))}
                    </View>
                  </View>
                </View>

                <View style={styles.col}>
                  <Text style={styles.fieldLabel}>END TIME</Text>
                  <View style={styles.segmentField}>
                    <TextInput
                      style={styles.segmentInput}
                      value={form.endTimeParts.hour}
                      keyboardType="number-pad"
                      maxLength={2}
                      placeholder="hh"
                      placeholderTextColor="#6d7397"
                      onChangeText={value =>
                        setForm(prev => ({
                          ...prev,
                          endTimeParts: { ...prev.endTimeParts, hour: pad2(value) },
                        }))
                      }
                    />
                    <Text style={styles.segmentSlash}>:</Text>
                    <TextInput
                      style={styles.segmentInput}
                      value={form.endTimeParts.minute}
                      keyboardType="number-pad"
                      maxLength={2}
                      placeholder="mm"
                      placeholderTextColor="#6d7397"
                      onChangeText={value =>
                        setForm(prev => ({
                          ...prev,
                          endTimeParts: { ...prev.endTimeParts, minute: pad2(value) },
                        }))
                      }
                    />
                    <View style={styles.periodWrap}>
                      {(['AM', 'PM'] as const).map(period => (
                        <TouchableOpacity
                          key={period}
                          style={[
                            styles.periodButton,
                            form.endTimeParts.period === period && styles.periodButtonActive,
                          ]}
                          onPress={() =>
                            setForm(prev => ({
                              ...prev,
                              endTimeParts: { ...prev.endTimeParts, period },
                            }))
                          }
                          activeOpacity={0.85}
                        >
                          <Text
                            style={[
                              styles.periodButtonText,
                              form.endTimeParts.period === period && styles.periodButtonTextActive,
                            ]}
                          >
                            {period}
                          </Text>
                        </TouchableOpacity>
                      ))}
                    </View>
                  </View>
                </View>
              </View>

              <Text style={styles.fieldLabel}>LOCATION</Text>
              <TextInput
                style={styles.input}
                placeholder="Room, Discord, Zoom..."
                placeholderTextColor="#6d7397"
                value={form.location}
                onChangeText={value => setForm(prev => ({ ...prev, location: value }))}
              />

              <Text style={styles.fieldLabel}>NOTES</Text>
              <TextInput
                style={[styles.input, styles.notesInput]}
                placeholder="Optional..."
                placeholderTextColor="#6d7397"
                multiline
                value={form.description}
                onChangeText={value => setForm(prev => ({ ...prev, description: value }))}
              />

              {formError ? <Text style={styles.errorText}>{formError}</Text> : null}

              <View style={styles.modalActions}>
                <TouchableOpacity style={styles.modalGhostButton} onPress={() => setShowCreate(false)} activeOpacity={0.85}>
                  <Text style={styles.modalGhostText}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.modalButton} onPress={handleSave} activeOpacity={0.85}>
                  <Text style={styles.modalButtonText}>{editMode ? 'Save Changes' : 'Create Event'}</Text>
                </TouchableOpacity>
              </View>
              </ScrollView>
            </TouchableOpacity>
          </TouchableOpacity>
        </Modal>

        <Modal visible={Boolean(selected) && !showCreate} transparent animationType="fade">
          <TouchableOpacity style={styles.modalOverlay} activeOpacity={1} onPress={() => setSelected(null)}>
            <View style={styles.modalCard}>
              <Text style={styles.modalTitle}>{selected?.title}</Text>
              {selected ? (
                <>
                  <Text style={[styles.modalLine, styles.modalTypeLine, { color: TYPE_COLOR[selected.type] || '#fff' }]}>
                    {TYPE_ICON[selected.type] || '◉'} {selected.type}
                  </Text>
                  <Text style={styles.modalLine}>Date: {selected.date}</Text>
                  <Text style={styles.modalLine}>
                    Time: {formatTime(selected.startTime)}
                    {selected.endTime ? ` - ${formatTime(selected.endTime)}` : ''}
                  </Text>
                  <Text style={styles.modalLine}>For: {selected.for}</Text>
                  {selected.location ? <Text style={styles.modalLine}>Location: {selected.location}</Text> : null}
                  {selected.description ? <Text style={styles.modalLine}>Notes: {selected.description}</Text> : null}
                </>
              ) : null}

              <View style={styles.modalActions}>
                <TouchableOpacity
                  style={styles.modalButton}
                  onPress={() => {
                    if (selected) markEventDone(selected.id);
                    setSelected(null);
                  }}
                  activeOpacity={0.85}
                >
                  <Text style={styles.modalButtonText}>Mark Done</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.modalGhostButton}
                  onPress={() => {
                    if (selected) openEdit(selected);
                  }}
                  activeOpacity={0.85}
                >
                  <Text style={styles.modalGhostText}>Edit</Text>
                </TouchableOpacity>
              </View>
            </View>
          </TouchableOpacity>
        </Modal>
      </View>
    </AppBackground>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { paddingHorizontal: 4, paddingBottom: 18 },
  monthBar: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 4,
    marginBottom: 4,
    gap: 10,
  },
  arrowButton: {
    width: 34,
    height: 34,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#23254d',
    backgroundColor: 'rgba(16, 18, 41, 0.92)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  arrowText: {
    color: '#796cff',
    fontSize: 18,
    fontWeight: '700',
  },
  monthLabel: {
    color: '#c5c8df',
    fontSize: 16,
    fontWeight: '700',
  },
  calendarCard: {
    backgroundColor: 'rgba(18, 17, 38, 0.9)',
    borderRadius: 18,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#1d2144',
  },
  daysRow: {
    flexDirection: 'row',
    backgroundColor: 'rgba(17, 19, 41, 0.9)',
  },
  dayHeader: {
    width: `${100 / 7}%`,
    textAlign: 'center',
    color: '#4f5678',
    fontSize: 10,
    fontWeight: '800',
    paddingVertical: 12,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  cell: {
    width: `${100 / 7}%`,
    minHeight: 80,
    padding: 5,
    borderTopWidth: 1,
    borderRightWidth: 1,
    borderColor: '#151933',
  },
  emptyCell: {
    opacity: 0.35,
  },
  pastCell: {
    opacity: 0.5,
  },
  dayChip: {
    alignSelf: 'flex-start',
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  todayChip: {
    backgroundColor: '#6f68f8',
  },
  dayNumber: {
    color: '#5e6488',
    fontSize: 10,
    fontWeight: '700',
  },
  todayNumber: {
    color: '#fff',
  },
  eventChip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#2d3356',
    borderRadius: 6,
    paddingHorizontal: 4,
    paddingVertical: 2,
    marginBottom: 3,
    gap: 3,
  },
  eventTypeTiny: {
    fontSize: 8,
    fontWeight: '800',
  },
  eventChipText: {
    color: '#9ea8d1',
    fontSize: 7,
    flex: 1,
  },
  moreEventsText: {
    color: '#7e86bc',
    fontSize: 8,
    fontWeight: '700',
  },
  floatingButton: {
    alignSelf: 'flex-end',
    marginTop: 10,
    marginRight: 16,
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: '#6f68f8',
    alignItems: 'center',
    justifyContent: 'center',
  },
  floatingButtonText: {
    color: '#fff',
    fontSize: 30,
    lineHeight: 32,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(2,4,14,0.72)',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: {
    backgroundColor: '#121126',
    borderRadius: 20,
    padding: 18,
    borderWidth: 1,
    borderColor: '#2b2e5f',
    maxHeight: '88%',
  },
  modalScroll: {
    maxHeight: '100%',
  },
  modalScrollContent: {
    paddingBottom: 6,
  },
  modalTitle: {
    color: '#fff',
    fontSize: 20,
    fontWeight: '800',
    marginBottom: 12,
  },
  fieldLabel: {
    color: '#7f88b8',
    fontSize: 13,
    fontWeight: '800',
    marginBottom: 8,
  },
  input: {
    borderWidth: 1,
    borderColor: '#2f3564',
    borderRadius: 12,
    backgroundColor: '#181833',
    color: '#fff',
    paddingHorizontal: 12,
    paddingVertical: 12,
    marginBottom: 10,
  },
  notesInput: {
    minHeight: 80,
    textAlignVertical: 'top',
  },
  typeIconsRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 12,
  },
  typeIconButton: {
    width: 52,
    height: 52,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#303661',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#11142d',
  },
  typeIconButtonActive: {
    borderColor: '#2dd4d4',
    backgroundColor: '#112d44',
  },
  typeIconText: {
    color: '#aab1d5',
    fontSize: 20,
    fontWeight: '800',
  },
  rowTwoCol: {
    flexDirection: 'column',
    gap: 8,
    marginBottom: 10,
  },
  col: {
    width: '100%',
  },
  segmentField: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'nowrap',
    borderWidth: 1,
    borderColor: '#2f3564',
    borderRadius: 12,
    backgroundColor: '#181833',
    paddingHorizontal: 6,
    minHeight: 50,
  },
  segmentInput: {
    color: '#fff',
    fontSize: 18,
    fontWeight: '700',
    minWidth: 26,
    textAlign: 'center',
    paddingVertical: 4,
    paddingHorizontal: 0,
  },
  segmentYearInput: {
    minWidth: 52,
  },
  segmentSlash: {
    color: '#8f96bd',
    fontSize: 16,
    fontWeight: '700',
    marginHorizontal: 2,
  },
  periodWrap: {
    marginLeft: 4,
    flexDirection: 'row',
    gap: 2,
    flexShrink: 1,
  },
  periodButton: {
    borderWidth: 1,
    borderColor: '#303661',
    borderRadius: 8,
    paddingHorizontal: 5,
    paddingVertical: 3,
  },
  periodButtonActive: {
    borderColor: '#7a74f7',
    backgroundColor: '#2b2958',
  },
  periodButtonText: {
    color: '#aab1d5',
    fontSize: 10,
    fontWeight: '700',
  },
  periodButtonTextActive: {
    color: '#fff',
  },
  dropdownField: {
    borderWidth: 1,
    borderColor: '#2f3564',
    borderRadius: 12,
    backgroundColor: '#181833',
    minHeight: 50,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
  },
  dropdownText: {
    color: '#d7dbef',
    fontSize: 16,
    fontWeight: '600',
  },
  dropdownCaret: {
    color: '#aab1d5',
    fontSize: 18,
    marginLeft: 'auto',
  },
  dropdownMenu: {
    marginTop: 6,
    backgroundColor: '#141735',
    borderWidth: 1,
    borderColor: '#2f3564',
    borderRadius: 10,
    overflow: 'hidden',
  },
  dropdownOption: {
    paddingHorizontal: 10,
    paddingVertical: 9,
  },
  dropdownOptionActive: {
    backgroundColor: '#252a54',
  },
  dropdownOptionText: {
    color: '#d7dbef',
  },
  errorText: {
    color: '#ff7d99',
    marginTop: 4,
  },
  modalLine: {
    color: '#c7cbe4',
    marginBottom: 8,
    lineHeight: 20,
  },
  modalTypeLine: {
    fontWeight: '800',
    textTransform: 'capitalize',
  },
  modalActions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 14,
  },
  modalButton: {
    flex: 1,
    borderRadius: 14,
    backgroundColor: '#7a74f7',
    paddingVertical: 12,
    alignItems: 'center',
  },
  modalButtonText: {
    color: '#fff',
    fontWeight: '700',
  },
  modalGhostButton: {
    flex: 1,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#313566',
    paddingVertical: 12,
    alignItems: 'center',
  },
  modalGhostText: {
    color: '#c8cdee',
    fontWeight: '700',
  },
});
