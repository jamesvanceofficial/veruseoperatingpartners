// Browser only. The chat shows on Home once the visitor has started a form.
const KEY = "verus_form_started";
export const FORM_STARTED = "verus:form-started";

export function markFormStarted(): void {
  if (hasStartedForm()) return;
  try {
    window.sessionStorage.setItem(KEY, "1");
  } catch {
    // Storage blocked: the event below still shows the button on this page.
  }
  window.dispatchEvent(new Event(FORM_STARTED));
}
export function hasStartedForm(): boolean {
  try {
    return window.sessionStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
}
