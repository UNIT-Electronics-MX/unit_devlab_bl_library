import type { Message } from "@models/message"

interface MessageBubbleProps {
    message: Message
}

export const MessageBubble = ({ message }: MessageBubbleProps) => {
    const isSent = message.type === "sent"

    return (
        <div className={`flex ${isSent ? "justify-end" : "justify-start"}`}>
            <p className={`max-w-[85%] rounded-xl border px-3 py-2 text-sm wrap-anywhere ${isSent
                ? "border-transparent bg-accent text-accent-foreground"
                : "bg-card text-card-foreground"}`}>
                {message.text}
            </p>
        </div>
    )
}
