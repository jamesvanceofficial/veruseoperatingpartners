import { BrandMark } from "@/shared/ui/BrandMark";
import { LoginPage } from "@/modules/auth/LoginPage";

export default function Login() {
  return (
    <div className="auth flex min-h-dvh flex-col items-center justify-center gap-8 px-4 py-10">
      <BrandMark size="lg" />
      <LoginPage />
    </div>
  );
}
