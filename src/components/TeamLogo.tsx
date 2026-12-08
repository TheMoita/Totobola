"use client";

import { useState } from "react";

interface TeamLogoProps {
  src: string | null;
  teamName: string;
  size?: "sm" | "lg";
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function TeamLogo({ src, teamName, size = "sm" }: TeamLogoProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const failed = !src || failedSrc === src;
  const isLarge = size === "lg";
  const px = isLarge ? 40 : 24;

  if (failed) {
    return (
      <span
        aria-hidden="true"
        className={
          isLarge
            ? "flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-neutral-200 bg-neutral-100 text-xs font-extrabold text-neutral-600"
            : "flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-[#E5E7EB] bg-[#F3F4F6] text-[10px] font-bold text-[#4B5563]"
        }
      >
        {getInitials(teamName)}
      </span>
    );
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt={teamName}
      width={px}
      height={px}
      loading="lazy"
      decoding="async"
      onError={() => setFailedSrc(src)}
      className={
        isLarge
          ? "h-10 w-10 shrink-0 object-contain"
          : "h-6 w-6 shrink-0 rounded-full bg-white object-contain"
      }
    />
  );
}
