import React from 'react';

interface EliteComplyLogoProps {
  variant?: 'compact' | 'default' | 'icon';
  subtitle?: string;
  className?: string;
}

export function EliteComplyLogo({
  variant = 'compact',
  subtitle,
  className = '',
}: EliteComplyLogoProps) {
  if (variant === 'icon') {
    return (
      <img
        src="/brand/elite-logo.png"
        alt="Elite Comply"
        className={`h-8 w-auto select-none ${className}`}
      />
    );
  }

  const isDefault = variant === 'default';

  return (
    <div className={`inline-flex items-center gap-2.5 min-w-0 ${className}`} dir="ltr">
      <img
        src="/brand/elite-logo.png"
        alt="Elite Hospital mark"
        className={`w-auto shrink-0 select-none drop-shadow-[0_1px_3px_rgba(12,110,114,0.14)] ${
          isDefault ? 'h-11' : 'h-8'
        }`}
      />
      <div className="min-w-0">
        <div className="flex items-center leading-none select-none">
          {/* Signature three-bar E from Elite Hospital brand */}
          <span
            className={`inline-flex flex-col justify-between shrink-0 ${
              isDefault ? 'w-[22px] h-[23px] me-[2px]' : 'w-[14px] h-[15px] me-[1.5px]'
            }`}
            aria-hidden="true"
          >
            <span
              className={`block bg-[#374147] rounded-[1px] -skew-x-6 ${
                isDefault ? 'h-[4px]' : 'h-[2.6px]'
              }`}
            />
            <span
              className={`block w-[86%] bg-[#374147] rounded-[1px] -skew-x-6 ${
                isDefault ? 'h-[4px]' : 'h-[2.6px]'
              }`}
            />
            <span
              className={`block bg-[#374147] rounded-[1px] -skew-x-6 ${
                isDefault ? 'h-[4px]' : 'h-[2.6px]'
              }`}
            />
          </span>
          <span
            className={`font-bold tracking-[-0.03em] text-[#374147] ${
              isDefault ? 'text-[30px]' : 'text-[20px]'
            }`}
          >
            lite
          </span>
          <span
            className={`font-handwritten font-semibold text-[#0C6E72] inline-block -rotate-2 relative ${
              isDefault
                ? 'text-[38px] ms-1.5 translate-y-[2px]'
                : 'text-[26px] ms-1 translate-y-[1.5px]'
            }`}
          >
            Comply
            <span
              aria-hidden="true"
              className={`block absolute inset-x-0.5 rounded-full bg-gradient-to-r from-[#0C6E72]/60 via-[#24B8B4]/55 to-transparent -rotate-1 ${
                isDefault ? 'bottom-[3px] h-[2px]' : 'bottom-[2px] h-[1.5px]'
              }`}
            />
          </span>
        </div>
        {subtitle && (
          <div className="text-[11px] text-[#52606D] mt-1 truncate leading-tight">{subtitle}</div>
        )}
      </div>
    </div>
  );
}
