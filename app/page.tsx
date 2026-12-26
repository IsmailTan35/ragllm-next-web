import { Suspense } from "react";
import ChatView from "@/components/chat/ChatView";

// ChatView reads the ?c=<id> value from the URL; so it must be inside Suspense.
export default function ChatPage() {
  return (
    <Suspense fallback={null}>
      <ChatView />
    </Suspense>
  );
}
