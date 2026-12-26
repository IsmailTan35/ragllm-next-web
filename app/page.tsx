import { Suspense } from "react";
import ChatView from "@/components/chat/ChatView";

// ChatView adresteki ?c=<id> değerini okur; bu yüzden Suspense içinde olmalı.
export default function ChatPage() {
  return (
    <Suspense fallback={null}>
      <ChatView />
    </Suspense>
  );
}
