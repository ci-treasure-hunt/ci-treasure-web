"use client";

import { useFormStatus } from "react-dom";

/** Submit button for a server-action form. Asks first when `confirm` is set. */
export function ConfirmSubmit({
  children,
  confirm,
  className = "rounded-full border border-(--color-sand-strong) px-3 py-2 text-xs font-semibold",
}: {
  children: React.ReactNode;
  confirm?: string;
  className?: string;
}) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      onClick={(e) => {
        if (confirm && !window.confirm(confirm)) e.preventDefault();
      }}
      className={`${className} disabled:opacity-50`}
    >
      {children}
    </button>
  );
}
