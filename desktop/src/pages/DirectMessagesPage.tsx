import { useAuthStore } from '../stores/auth.store';
import { useWorkspaceStore } from '../stores/workspace.store';
import { ProjectChatPane } from '../components/ProjectChatPane';

export function DirectMessagesPage() {
  const { user } = useAuthStore();
  const { conversations, selectedConversationId } = useWorkspaceStore();

  const conv = conversations.find((c) => c.id === selectedConversationId) ?? null;
  const peer = conv?.participants.find((p) => p.userId !== user?.id)?.user;

  if (!conv) {
    return (
      <div className="flex h-full items-center justify-center bg-slate-50 p-8 text-center text-[14px] text-slate-400">
        Chọn một nhân sự ở mục &ldquo;Tin nhắn riêng&rdquo; bên thanh trái để bắt đầu trò chuyện.
      </div>
    );
  }

  return (
    <ProjectChatPane
      conversationId={conv.id}
      title={peer ? `Tin nhắn riêng — ${peer.fullName}` : 'Tin nhắn riêng'}
      canPinAndConvert={false}
    />
  );
}
