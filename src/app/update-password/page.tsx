import { BrandMark } from "@/shared/ui/BrandMark";
import { UpdatePasswordPage } from "@/modules/auth/UpdatePasswordPage";

export default function UpdatePassword() {
  return (
    <div className="auth flex min-h-dvh flex-col items-center justify-center gap-8 px-4 py-10">
      <BrandMark size="lg" />
      <UpdatePasswordPage />
    </div>
  );
}
