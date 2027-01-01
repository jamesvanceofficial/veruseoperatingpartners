import { handle } from "@/modules/assistant/route";
import { StaffError } from "@/modules/assistant/staff";
import { addNote, draftFor, giveBack, markAnswered, readKey, sendChatTo, sendEmailTo, sendTextTo, take } from "@/modules/thread/actions";

type Context = { params: Promise<{ key: string }> };

/** Stage 70 — everything staff can do in one thread. */
export async function POST(request: Request, { params }: Context) {
  const t = readKey((await params).key);
  return handle(request, "staff", "a thread", async ({ admin, userId, body }) => {
    if (!t) throw new StaffError("That conversation is no longer there. Reload the page.");
    switch (body.action) {
      case "text":
        return { message: await sendTextTo(admin, t, userId, body.body) };
      case "email":
        return { message: await sendEmailTo(admin, t, userId, body.body, body.subject) };
      case "chat":
        return { message: await sendChatTo(admin, t, userId, body.body) };
      case "note":
        return { message: await addNote(admin, t, userId, body.body) };
      case "draft":
        return { draft: await draftFor(admin, t, body.channel) };
      case "take_over":
        await take(admin, t, userId);
        return { message: "It's yours. The assistant is quiet until you hand it back." };
      case "hand_back":
        await giveBack(admin, t);
        return { message: "Handed back. The assistant answers from the next message on." };
      case "answered":
        await markAnswered(admin, t, userId);
        return { message: "Taken off the waiting list." };
      default:
        throw new StaffError("That button isn't known. Reload the page.");
    }
  });
}
