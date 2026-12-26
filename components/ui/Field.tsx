import type {
  ComponentProps,
  InputHTMLAttributes,
  ReactNode,
  SelectHTMLAttributes,
} from "react";
import { cn } from "@/lib/cn";

const CONTROL =
  "rounded-md border border-line bg-bg px-3 text-sm text-fg placeholder:text-muted " +
  "transition-colors hover:border-muted/60 focus-visible:border-accent " +
  "disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-danger";

/** className içinde genişlik (w-...) verilmediyse denetim satırı doldurur. */
function width(className?: string): string | false {
  return !/(^|\s)w-/.test(className ?? "") && "w-full";
}

export function Input({ className, ...rest }: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={cn(CONTROL, width(className), "h-9", className)} {...rest} />;
}

/** `ref` de verilebilir (ör. düzenleyiciye odaklanmak için). */
export function Textarea({ className, ...rest }: ComponentProps<"textarea">) {
  return <textarea className={cn(CONTROL, width(className), "py-2", className)} {...rest} />;
}

export function Select({ className, ...rest }: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select className={cn(CONTROL, width(className), "h-9 pr-8", className)} {...rest} />;
}

/**
 * Etiket + denetim + yardım/hata metni. Denetimi `children` olarak verin:
 * <Field label="Sorgu"><Input ... /></Field>
 */
export function Field({
  label,
  hint,
  error,
  className,
  children,
}: {
  label: ReactNode;
  hint?: ReactNode;
  error?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <label className={cn("flex flex-col gap-1 text-sm", className)}>
      <span className="font-medium">{label}</span>
      {children}
      {error ? (
        <span role="alert" className="text-xs text-danger">
          {error}
        </span>
      ) : (
        hint && <span className="text-xs text-muted">{hint}</span>
      )}
    </label>
  );
}
