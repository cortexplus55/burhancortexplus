import { CreateClassForm } from "@/components/student/create-class-form";
import { JoinClassForm } from "@/components/student/join-class-form";

export function GroupEntry({ initialCode, empty }: { initialCode: string; empty: boolean }) {
  return (
    <div className="v2-group-entry grid min-w-0 gap-4">
      {empty ? <span className="v2-gem v2-gem-12" aria-hidden /> : null}
      <JoinClassForm initialCode={initialCode} />
      <details>
        <summary className="min-h-11 cursor-pointer py-3 text-center font-medium">Yeni grup kur</summary>
        <CreateClassForm />
      </details>
    </div>
  );
}
