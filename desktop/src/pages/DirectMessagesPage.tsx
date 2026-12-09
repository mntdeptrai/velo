import { useState } from 'react';
import { Search } from 'lucide-react';
import { useAuthStore } from '../stores/auth.store';
import { useWorkspaceStore } from '../stores/workspace.store';
import { getInitials, sortColleaguesByActivity } from '../lib/workspace';
import { ProjectChatPane } from '../components/ProjectChatPane';

export function DirectMessagesPage() {
  const { user } = useAuthStore();
  const {
    users,
    onlineUserIds,
    conversations,
    selectedConversationId,
    openDirectChat,
  } = useWorkspaceStore();

  const [search, setSearch] = useState('');

  const dmUnreadByUserId = new Map<string, number>();
  for (const conv of conversations) {
    if (conv.type !== 'direct' || (conv.unreadCount ?? 0) <= 0) continue;
    for (const participant of conv.participants) {
      if (participant.userId !== user?.id) {
        dmUnreadByUserId.set(participant.userId, conv.unreadCount ?? 0);
      }
    }
  }

  const colleagues = sortColleaguesByActivity(
    users.filter((u) => u.id !== user?.id && u.isActive),
    conversations,
    user?.id,
  ).filter((u) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return u.fullName.toLowerCase().includes(q);
  });

  const conv = conversations.find((c) => c.id === selectedConversationId) ?? null;
  const peer = conv?.participants.find((p) => p.userId !== user?.id)?.user;

  return (
    <div className="flex h-full overflow-hidden bg-slate-50">
      <div
        className={`${
          conv ? 'hidden md:flex' : 'flex'
        } w-full shrink-0 flex-col border-r border-slate-200 bg-white md:w-64`}
      >
        <div className="border-b border-slate-200 px-3.5 py-3">
          <div className="text-[14px] font-semibold text-slate-900">
            Tin nhắn riêng ({colleagues.length})
          </div>
          <div className="relative mt-2">
            <Search className="pointer-events-none absolute top-2 left-2.5 h-3.5 w-3.5 text-slate-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Tìm nhân sự..."
              className="w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 pr-3 pl-8 text-[13px] text-slate-900 outline-none focus:border-indigo-600 focus:bg-white"
            />
          </div>
        </div>

        <div className="flex-1 space-y-0.5 overflow-y-auto p-2">
          {colleagues.length === 0 ? (
            <div className="px-2 py-4 text-center text-[13px] text-slate-400">
              Không tìm thấy nhân sự.
            </div>
          ) : (
            colleagues.map((person) => {
              const online = onlineUserIds.includes(person.id);
              const dmUnread = dmUnreadByUserId.get(person.id) ?? 0;
              const isSelected = peer?.id === person.id;
              return (
                <button
                  key={person.id}
                  type="button"
                  onClick={() => void openDirectChat(person.id)}
                  className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[13px] font-medium transition ${
                    isSelected
                      ? 'bg-indigo-50 text-indigo-700'
                      : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  <div className="relative flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-slate-200 text-[10px] font-semibold text-slate-700">
                    {getInitials(person.fullName)}
                    <span
                      className={`absolute -right-0.5 -bottom-0.5 h-2 w-2 rounded-full border border-white ${
                        online ? 'bg-emerald-500' : 'bg-slate-300'
                      }`}
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="truncate">{person.fullName}</div>
                  </div>
                  {person.systemRole === 'boss' && (
                    <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700">
                      Boss
                    </span>
                  )}
                  {dmUnread > 0 && (
                    <span className="min-w-[18px] rounded-full bg-rose-500 px-1.5 py-0.5 text-center text-[10px] font-semibold leading-none text-white tabular-nums">
                      {dmUnread > 99 ? '99+' : dmUnread}
                    </span>
                  )}
                </button>
              );
            })
          )}
        </div>
      </div>

      <div className={`${conv ? 'flex' : 'hidden md:flex'} min-w-0 flex-1 flex-col`}>
        {conv ? (
          <ProjectChatPane
            conversationId={conv.id}
            title={peer ? `Tin nhắn riêng — ${peer.fullName}` : 'Tin nhắn riêng'}
            canPinAndConvert={false}
          />
        ) : (
          <div className="flex h-full items-center justify-center p-8 text-center text-[14px] text-slate-400">
            Chọn một nhân sự bên trái để bắt đầu trò chuyện.
          </div>
        )}
      </div>
    </div>
  );
}
