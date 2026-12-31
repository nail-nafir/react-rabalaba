import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { Radio } from "lucide-react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

interface AuthCardProps {
  title: string;
  description: string;
  children: ReactNode;
}

/** Centered shadcn login-03 logo + card wrapper shared by /login and /register. */
export function AuthCard({ title, description, children }: AuthCardProps) {
  return (
    <div className="flex w-full max-w-sm flex-col gap-6">
      <Link
        to="/"
        className="group flex items-center gap-2.5 self-center hover:no-underline"
      >
        <div className="relative flex h-8 w-8 items-center justify-center rounded-lg bg-linear-to-br from-primary via-primary/80 to-primary/60 text-primary-foreground shadow-lg shadow-primary/20 transition-all duration-300 group-hover:scale-105 group-hover:shadow-primary/30">
          <Radio className="relative z-10 h-4 w-4" aria-hidden="true" />
          <div className="absolute inset-0 z-0 rounded-lg border border-white/20" />
        </div>
        <div className="flex flex-col -space-y-0.5">
          <span className="text-[15px] font-black leading-none tracking-tighter uppercase text-foreground">
            Raba<span className="text-primary">Laba</span>
          </span>
          <span className="mt-1 text-[8px] font-bold leading-none tracking-[0.2em] uppercase text-muted-foreground">
            Terminal
          </span>
        </div>
      </Link>

      <Card className="bg-card/95 shadow-lg backdrop-blur-xs">
        <CardHeader className="text-center">
          <CardTitle className="text-xl">{title}</CardTitle>
          <CardDescription>{description}</CardDescription>
        </CardHeader>
        <CardContent>{children}</CardContent>
      </Card>
    </div>
  );
}
