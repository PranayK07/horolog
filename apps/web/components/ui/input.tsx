"use client";

import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";
import { Eye, EyeOff, X } from "lucide-react";

const inputVariants = cva(
  "flex min-w-0 w-full rounded-control border bg-surface px-3 py-2 text-body text-fg tabular-nums placeholder:text-fg-muted transition-[box-shadow,border-color] duration-150 shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/25 focus-visible:border-accent disabled:cursor-not-allowed disabled:opacity-50 pointer-coarse:text-base pointer-coarse:min-h-11 file:border-0 file:bg-transparent file:text-body file:font-medium",
  {
    variants: {
      variant: {
        default: "border-line-strong hover:border-fg-muted/60",
        destructive:
          "border-danger focus-visible:border-danger focus-visible:ring-danger/25",
        ghost:
          "border-transparent bg-sunk shadow-none focus-visible:bg-surface",
      },
      size: {
        default: "h-9 px-3 py-2",
        sm: "h-8 px-2 py-1 text-caption",
        lg: "h-10 px-4 py-2",
        xl: "h-12 px-6 py-3 text-base",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

export interface InputProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, "size">,
    VariantProps<typeof inputVariants> {
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
  error?: boolean;
  clearable?: boolean;
  onClear?: () => void;
}

const Input = React.forwardRef<HTMLInputElement, InputProps>(
  (
    {
      className,
      variant,
      size,
      type = "text",
      leftIcon,
      rightIcon,
      error,
      clearable,
      onClear,
      value,
      defaultValue,
      onChange,
      ...props
    },
    ref,
  ) => {
    const [showPassword, setShowPassword] = React.useState(false);
    const [internalValue, setInternalValue] = React.useState(
      defaultValue ?? "",
    );

    const inputRef = React.useRef<HTMLInputElement>(null);
    React.useImperativeHandle(ref, () => inputRef.current!);

    const inputVariant = error ? "destructive" : variant;
    const isPassword = type === "password";
    const actualType = isPassword && showPassword ? "text" : type;

    const isControlled = value !== undefined;
    const inputValue = isControlled ? value : internalValue;
    const showClearButton =
      clearable && !props.disabled && !props.readOnly && String(inputValue ?? "").length > 0;

    const controls = Number(!!rightIcon) + Number(isPassword) + Number(!!showClearButton);

    const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
      if (!isControlled) {
        setInternalValue(e.target.value);
      }
      onChange?.(e);
    };

    const handleClear = () => {
      const inputElement = inputRef.current;

      if (inputElement) {
        inputElement.value = "";
        const event = new Event('input', { bubbles: true });
        Object.defineProperty(event, 'target', {
          writable: false,
          value: inputElement
        });
        inputElement.dispatchEvent(event);
        inputElement.focus();
      }

      if (!isControlled) {
        setInternalValue("");
      }

      onClear?.();

      if (onChange) {
        const syntheticEvent = {
          target: { value: "" },
          currentTarget: { value: "" },
          preventDefault: () => {},
          stopPropagation: () => {},
        } as React.ChangeEvent<HTMLInputElement>;
        onChange(syntheticEvent);
      }
    };

    const togglePasswordVisibility = () => {
      setShowPassword(!showPassword);
    };

    return (
      <div className="relative min-w-0 w-full">
        {leftIcon && (
          <div className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground [&_svg]:size-4 [&_svg]:shrink-0 z-10">
            {leftIcon}
          </div>
        )}

        <input
          type={actualType}
          className={cn(
            inputVariants({ variant: inputVariant, size, className }),
            leftIcon && "pl-10",
            controls === 1 && "pr-10 pointer-coarse:pr-12",
            controls === 2 && "pr-16 pointer-coarse:pr-24",
            controls === 3 && "pr-24 pointer-coarse:pr-36"
          )}
          ref={inputRef}
          {...(isControlled
            ? { value: inputValue }
            : { defaultValue })}
          onChange={handleInputChange}
          {...props}
        />

        {(rightIcon || isPassword || showClearButton) && (
          <div className="absolute right-1 top-1/2 z-10 flex -translate-y-1/2 items-center">
            {rightIcon && (
              <div className="grid size-7 place-items-center text-fg-muted [&_svg]:size-4">
                {rightIcon}
              </div>
            )}

            {showClearButton && (
              <button
                type="button"
                onClick={handleClear}
                className="grid size-7 place-items-center rounded-md text-fg-muted transition-colors hover:bg-sunk hover:text-fg pointer-coarse:size-11 [&_svg]:size-4"
                aria-label="Clear field"
              >
                <X />
              </button>
            )}

            {isPassword && (
              <button
                type="button"
                onClick={togglePasswordVisibility}
                className="grid size-7 place-items-center rounded-md text-fg-muted transition-colors hover:bg-sunk hover:text-fg pointer-coarse:size-11 [&_svg]:size-4"
                aria-label={showPassword ? "Hide password" : "Show password"}
                disabled={props.disabled}
              >
                {showPassword ? <EyeOff /> : <Eye />}
              </button>
            )}
          </div>
        )}
      </div>
    );
  },
);

Input.displayName = "Input";

export { Input, inputVariants };
