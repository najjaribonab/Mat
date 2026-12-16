"use client";

export default function PrintButton({
  label = "چاپ",
  className = "no-print rounded-xl border bg-white px-4 py-2 text-sm",
}: {
  label?: string;
  className?: string;
}) {
  return (
    <button type="button" onClick={() => window.print()} className={className}>
      {label}
    </button>
  );
}
