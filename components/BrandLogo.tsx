'use client';

import React from 'react';

interface BrandLogoProps {
  size?: 'sm' | 'md' | 'lg';
  showWordmark?: boolean;
  className?: string;
}

const SIZE_MAP = {
  sm: { img: 'w-7 h-7 rounded-lg', text: 'text-xl' },
  md: { img: 'w-8 h-8 rounded-lg', text: 'text-2xl' },
  lg: { img: 'w-10 h-10 rounded-xl', text: 'text-2xl' },
} as const;

export default function BrandLogo({
  size = 'sm',
  showWordmark = true,
  className = '',
}: BrandLogoProps) {
  const styles = SIZE_MAP[size];

  return (
    <span className={`inline-flex items-center gap-2.5 shrink-0 ${className}`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/logo.png"
        alt="Verity QA logo"
        width={40}
        height={40}
        className={`${styles.img} object-cover ring-1 ring-ink/10 dark:ring-white/15 shrink-0`}
      />
      {showWordmark && (
        <span
          className={`font-display ${styles.text} font-medium tracking-[-0.02em] text-ink leading-none`}
        >
          Verity QA
        </span>
      )}
    </span>
  );
}
