/** In place of a sent form when no call is offered: not qualified, or waiting for review. */
export function DetailsReceived() {
  return (
    <div role="status" className="lead-form">
      <h2 className="text-[24px] leading-tight sm:text-[28px]">Thank you. We&apos;ve got your details.</h2>
      <p className="text-[16px] leading-relaxed">We appreciate you taking the time to tell us about yourself.</p>
    </div>
  );
}
