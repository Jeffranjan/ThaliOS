"use client"

import {
  CircleCheckIcon,
  InfoIcon,
  Loader2Icon,
  OctagonXIcon,
  TriangleAlertIcon,
} from "lucide-react"
import { useTheme } from "next-themes"
import { Toaster as Sonner, type ToasterProps } from "sonner"

const Toaster = ({ ...props }: ToasterProps) => {
  const { theme = "system" } = useTheme()

  return (
    <Sonner
      theme={theme as ToasterProps["theme"]}
      className="toaster group"
      icons={{
        success: <CircleCheckIcon className="size-4" />,
        info: <InfoIcon className="size-4" />,
        warning: <TriangleAlertIcon className="size-4" />,
        error: <OctagonXIcon className="size-4" />,
        loading: <Loader2Icon className="size-4 animate-spin" />,
      }}
      style={
        {
          "--normal-bg": "#f5f5f4",
          "--normal-text": "#1c1917",
          "--normal-border": "#78716c",
          "--success-bg": "#dcfce7",
          "--success-text": "#14532d",
          "--success-border": "#16a34a",
          "--info-bg": "#dbeafe",
          "--info-text": "#1e3a8a",
          "--info-border": "#2563eb",
          "--warning-bg": "#fef3c7",
          "--warning-text": "#78350f",
          "--warning-border": "#d97706",
          "--error-bg": "#fee2e2",
          "--error-text": "#7f1d1d",
          "--error-border": "#dc2626",
          "--border-radius": "var(--radius-lg)",
        } as React.CSSProperties
      }
      toastOptions={{
        classNames: {
          toast: "border-[1.5px]! border-l-4! shadow-xl! ring-1! ring-black/10!",
          title: "font-semibold!",
          description: "text-current! opacity-90!",
          actionButton: "font-semibold!",
        },
      }}
      {...props}
    />
  )
}

export { Toaster }
