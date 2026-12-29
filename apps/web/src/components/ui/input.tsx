'use client';

import * as React from 'react';
import { cn } from '@/lib/utils';

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  /** Nonaktifkan pemisah ribuan (mis. untuk tahun produksi seperti 2026) */
  noFormat?: boolean;
}

function formatCanonicalToDisplay(val: string | number | readonly string[] | undefined, noFormat?: boolean): string {
  if (val === undefined || val === null || val === '') return '';
  const str = String(val).trim();
  if (str === '' || str === '-') return str;

  const isNeg = str.startsWith('-');
  const unsigned = isNeg ? str.slice(1) : str;
  const [rawInt = '', rawDec] = unsigned.split('.');

  const cleanInt = rawInt.replace(/^0+(?=\d)/, '') || (rawDec !== undefined ? '0' : '0');
  const formattedInt = noFormat ? cleanInt : cleanInt.replace(/\B(?=(\d{3})+(?!\d))/g, '.');

  if (rawDec !== undefined) {
    return `${isNeg ? '-' : ''}${formattedInt},${rawDec}`;
  }
  return `${isNeg ? '-' : ''}${formattedInt}`;
}

function parseUserNumberInput(
  typed: string,
  allowNegative: boolean,
  noFormat?: boolean,
): { display: string; canonical: string } {
  const trimmed = typed.replace(/\s+/g, '');
  if (trimmed === '') return { display: '', canonical: '' };

  const isNeg = allowNegative && trimmed.startsWith('-');
  const unsigned = trimmed.replace(/-/g, '');
  if (unsigned === '') {
    return { display: isNeg ? '-' : '', canonical: '' };
  }

  // Strip thousand separator dots when formatting is enabled
  const withoutDots = noFormat ? unsigned.replace(/\./g, ',') : unsigned.replace(/\./g, '');
  const hasComma = withoutDots.includes(',');
  const [intRaw = '', ...rest] = withoutDots.split(',');
  const decRaw = rest.join('').replace(/\D/g, '');
  const intDigits = intRaw.replace(/\D/g, '');

  if (intDigits === '' && !hasComma) {
    return { display: isNeg ? '-' : '', canonical: '' };
  }

  // Strip leading zeros (e.g. "010000" -> "10000", keep single "0" when needed)
  const cleanInt = intDigits === '' ? '0' : intDigits.replace(/^0+(?=\d)/, '');
  const formattedInt = noFormat ? cleanInt : cleanInt.replace(/\B(?=(\d{3})+(?!\d))/g, '.');

  const sign = isNeg ? '-' : '';
  if (hasComma) {
    return {
      display: `${sign}${formattedInt},${decRaw}`,
      canonical: `${sign}${cleanInt}${decRaw ? `.${decRaw}` : ''}`,
    };
  }

  return {
    display: `${sign}${formattedInt}`,
    canonical: `${sign}${cleanInt}`,
  };
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, id, type = 'text', noFormat = false, value, defaultValue, onChange, onBlur, onFocus, min, placeholder, ...props }, ref) => {
    const generatedId = React.useId();
    const resolvedId = id ?? (props.name ? undefined : generatedId);
    const isNumber = type === 'number';
    const allowNegative = min === undefined || Number(min) < 0;

    const [displayText, setDisplayText] = React.useState<string>(() =>
      isNumber ? formatCanonicalToDisplay(value ?? defaultValue, noFormat) : '',
    );
    const [isFocused, setIsFocused] = React.useState(false);

    // Sync external value changes without clobbering user's in-progress typing (like "" or "10,")
    React.useEffect(() => {
      if (!isNumber) return;
      if (value === undefined) return;

      const incomingStr = value === null ? '' : String(value);
      const currentCanonical = parseUserNumberInput(displayText, allowNegative, noFormat).canonical;

      // If user cleared the box to "" while parent holds 0, keep the box empty!
      if (displayText === '' && (incomingStr === '' || incomingStr === '0')) {
        return;
      }
      // If user is typing "-" or trailing comma "10," and numeric value still matches, don't overwrite
      if (isFocused && currentCanonical !== '' && Number(currentCanonical) === Number(incomingStr)) {
        return;
      }
      if (incomingStr === currentCanonical) {
        return;
      }

      setDisplayText(formatCanonicalToDisplay(incomingStr, noFormat));
    }, [isNumber, value, displayText, isFocused, allowNegative, noFormat]);

    if (!isNumber) {
      return (
        <input
          ref={ref}
          id={resolvedId}
          type={type}
          value={value}
          defaultValue={defaultValue}
          onChange={onChange}
          onBlur={onBlur}
          onFocus={onFocus}
          min={min}
          placeholder={placeholder}
          className={cn(
            'flex h-10 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-1.5 text-sm font-medium text-slate-950 placeholder:font-normal placeholder:text-slate-400 shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/20 focus-visible:border-blue-600 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-500 sm:h-9',
            className,
          )}
          {...props}
        />
      );
    }

    return (
      <input
        ref={ref}
        id={resolvedId}
        type="text"
        inputMode="decimal"
        value={displayText}
        placeholder={placeholder ?? '0'}
        onFocus={(e) => {
          setIsFocused(true);
          onFocus?.(e);
        }}
        onBlur={(e) => {
          setIsFocused(false);
          if (displayText === '-' || displayText.endsWith(',')) {
            const parsed = parseUserNumberInput(displayText, allowNegative, noFormat);
            setDisplayText(parsed.canonical ? formatCanonicalToDisplay(parsed.canonical, noFormat) : '');
          }
          onBlur?.(e);
        }}
        onChange={(e) => {
          const { display, canonical } = parseUserNumberInput(e.target.value, allowNegative, noFormat);
          setDisplayText(display);
          if (onChange) {
            const syntheticEvent = {
              ...e,
              target: { ...e.target, value: canonical, name: props.name ?? e.target.name },
              currentTarget: { ...e.currentTarget, value: canonical, name: props.name ?? e.currentTarget.name },
            } as React.ChangeEvent<HTMLInputElement>;
            onChange(syntheticEvent);
          }
        }}
        className={cn(
          'flex h-10 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-1.5 font-mono text-sm font-medium text-slate-950 placeholder:font-normal placeholder:text-slate-400 shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/20 focus-visible:border-blue-600 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-500 sm:h-9',
          className,
        )}
        {...props}
      />
    );
  },
);
Input.displayName = 'Input';
