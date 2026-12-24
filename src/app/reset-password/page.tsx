import { BrandMark } from "@/shared/ui/BrandMark";
import { ResetPasswordPage } from "@/modules/auth/ResetPasswordPage";

export default function ResetPassword() {
  return (
    <div className="auth flex min-h-dvh flex-col items-center justify-center gap-8 px-4 py-10">
      <BrandMark size="lg" />
      <ResetPasswordPage />
    </div>
  );
}
