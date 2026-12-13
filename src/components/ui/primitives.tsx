"use client";

import React from "react";
import { cn } from "@/lib/utils";
import type {
  DuplicateStatus,
  ProcessingStatus,
  VerificationStatus,
  WarningSeverity,
} from "@/lib/types";

export function Card({
  className,
  children,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        "rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-sm transition-colors",
        className
      )}
      {...props}
    >
      {children}
    </div>
  );
}

export function CardHeader({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div
      className={cn(
        "flex items-center justify-between gap-3 border-b border-[var(--border-subtle)] px-5 py-3.5",
        className
      )}
    >
      {children}
    </div>
  );
}

export function CardTitle({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <h3
      className={cn(
        "text-sm font-semibold tracking-tight text-[var(--text-primary)]",
        className
      )}
    >
      {children}
    </h3>
  );
}

export function CardContent({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return <div className={cn("p-5", className)}>{children}</div>;
}

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "secondary" | "ghost" | "danger" | "outline";
  size?: "sm" | "md" | "lg";
}

export function Button({
  variant = "primary",
  size = "md",
  className,
  children,
  ...props
}: ButtonProps) {
  const variants: Record<NonNullable<ButtonProps["variant"]>, string> = {
    primary:
      "bg-[var(--accent)] text-white hover:bg-[var(--accent-hover)] shadow-sm border border-transparent",
    secondary:
      "bg-[var(--bg-elevated)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] border border-[var(--border-subtle)]",
    outline:
      "bg-transparent text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] border border-[var(--border-strong)]",
    ghost:
      "bg-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] border border-transparent",
    danger:
      "bg-rose-600/90 text-white hover:bg-rose-600 border border-transparent",
  };
  const sizes: Record<NonNullable<ButtonProps["size"]>, string> = {
    sm: "h-8 px-3 text-xs rounded-lg gap-1.5",
    md: "h-9 px-3.5 text-xs font-medium rounded-lg gap-2",
    lg: "h-10 px-4 text-sm font-medium rounded-lg gap-2",
  };

  return (
    <button
      className={cn(
        "inline-flex items-center justify-center font-medium transition-all disabled:opacity-50 disabled:pointer-events-none cursor-pointer",
        variants[variant],
        sizes[size],
        className
      )}
      {...props}
    >
      {children}
    </button>
  );
}

export function Input({
  className,
  ...props
}: React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      className={cn(
        "h-9 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none focus:ring-1 focus:ring-[var(--accent)] transition-colors",
        className
      )}
      {...props}
    />
  );
}

export function Select({
  className,
  children,
  ...props
}: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      className={cn(
        "h-9 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 text-xs text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none focus:ring-1 focus:ring-[var(--accent)] transition-colors",
        className
      )}
      {...props}
    >
      {children}
    </select>
  );
}

export function Badge({
  tone = "neutral",
  className,
  children,
}: {
  tone?: "neutral" | "indigo" | "emerald" | "amber" | "orange" | "rose" | "sky";
  className?: string;
  children: React.ReactNode;
}) {
  const tones: Record<string, string> = {
    neutral:
      "bg-[var(--bg-elevated)] text-[var(--text-secondary)] border-[var(--border-subtle)]",
    indigo:
      "bg-indigo-500/15 text-indigo-400 border-indigo-500/30",
    emerald:
      "bg-emerald-500/15 text-emerald-400 border-emerald-500/30",
    amber:
      "bg-amber-500/15 text-amber-400 border-amber-500/30",
    orange:
      "bg-orange-500/15 text-orange-400 border-orange-500/30",
    rose:
      "bg-rose-500/15 text-rose-400 border-rose-500/30",
    sky:
      "bg-sky-500/15 text-sky-400 border-sky-500/30",
  };
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium whitespace-nowrap",
        tones[tone],
        className
      )}
    >
      {children}
    </span>
  );
}

export function VerificationBadge({ status }: { status: VerificationStatus }) {
  switch (status) {
    case "verified":
      return <Badge tone="emerald">Verified</Badge>;
    case "needs_review":
      return <Badge tone="orange">Needs review</Badge>;
    case "flagged":
      return <Badge tone="rose">Critical issue</Badge>;
    default:
      return <Badge tone="amber">Unverified</Badge>;
  }
}

export function ProcessingBadge({ status }: { status: ProcessingStatus }) {
  switch (status) {
    case "verified":
      return <Badge tone="emerald">Verified</Badge>;
    case "extracted":
      return <Badge tone="sky">Extracted</Badge>;
    case "needs_review":
      return <Badge tone="orange">Needs review</Badge>;
    case "processing":
      return <Badge tone="indigo">Processing</Badge>;
    case "failed":
      return <Badge tone="rose">Failed</Badge>;
    default:
      return <Badge tone="neutral">Uploaded</Badge>;
  }
}

export function WarningSeverityBadge({ severity }: { severity: WarningSeverity }) {
  switch (severity) {
    case "critical":
      return <Badge tone="rose">Critical</Badge>;
    case "needs_review":
      return <Badge tone="orange">Needs review</Badge>;
    case "possible":
      return <Badge tone="amber">Possible issue</Badge>;
  }
}

export function DuplicateBadge({
  status,
  confidence,
}: {
  status: DuplicateStatus;
  confidence: number | null;
}) {
  if (status === "exact_duplicate") {
    return <Badge tone="rose">Exact duplicate (100%)</Badge>;
  }
  if (status === "likely_duplicate") {
    return (
      <Badge tone="orange">
        Likely duplicate{confidence ? ` (${confidence}%)` : ""}
      </Badge>
    );
  }
  if (status === "resolved_not_duplicate") {
    return <Badge tone="neutral">Not a duplicate</Badge>;
  }
  return null;
}

export function Skeleton({ className }: { className?: string }) {
  return (
    <div
      className={cn(
        "animate-pulse rounded-lg bg-[var(--bg-elevated)]",
        className
      )}
    />
  );
}

export function EmptyState({
  icon,
  title,
  description,
  actions,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  actions?: React.ReactNode;
}) {
  return (
    <Card className="border-dashed">
      <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
        <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--accent-text)]">
          {icon}
        </div>
        <h3 className="text-sm font-semibold text-[var(--text-primary)]">
          {title}
        </h3>
        <p className="mt-1.5 max-w-md text-xs leading-relaxed text-[var(--text-secondary)]">
          {description}
        </p>
        {actions ? (
          <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
            {actions}
          </div>
        ) : null}
      </div>
    </Card>
  );
}
