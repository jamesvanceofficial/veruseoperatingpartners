// Stage 42 — the example sequences <SystemInMotion> plays. Every one is
// invented demo data and is labeled "Example" on screen: no real client, no
// dollar amounts, no results.

export type MotionStep = { label: string } & (
  | { kind: "message" | "reply"; who: string; text: string }
  | { kind: "read"; fields: [string, string][] }
  | { kind: "assign"; options: string[]; pick: number }
  | { kind: "doc"; name: string; rows: string[]; stamp: string }
);

export type Scenario = { title: string; steps: [MotionStep, MotionStep, MotionStep, MotionStep, MotionStep] };

const define = <K extends string>(s: Record<K, Scenario>) => s;

export const SCENARIOS = define({
  home: {
    title: "A service call, start to finish",
    steps: [
      { label: "Request arrives", kind: "message", who: "Text, 6:42 AM", text: "Our walk-in cooler stopped overnight. Can someone come today?" },
      { label: "AI reads it", kind: "read", fields: [["Job", "Cooler repair"], ["When", "Today"], ["Site", "On file"]] },
      { label: "It is assigned", kind: "assign", options: ["Crew A, booked", "Crew B, free at 10", "Crew C, off today"], pick: 1 },
      { label: "Customer confirmed", kind: "reply", who: "To the customer", text: "You are booked for 10:00 today. Crew B is coming." },
      { label: "Invoice goes out", kind: "doc", name: "Invoice", rows: ["Labor from the job clock", "Parts from the work order"], stamp: "Sent" },
    ],
  },
  ai: {
    title: "A change to an order",
    steps: [
      { label: "Request arrives", kind: "message", who: "Email, 4:55 PM", text: "Can we move Thursday's delivery to Friday and add two pallets?" },
      { label: "AI reads it", kind: "read", fields: [["Order", "Found"], ["Change", "Friday, +2"], ["Stock", "Available"]] },
      { label: "It is assigned", kind: "assign", options: ["Send back", "Friday truck", "Hold for owner"], pick: 1 },
      { label: "Customer confirmed", kind: "reply", who: "To the customer", text: "Done. Friday morning, with the two extra pallets." },
      { label: "Invoice goes out", kind: "doc", name: "Invoice", rows: ["Order updated once", "Delivery date changed"], stamp: "Sent" },
    ],
  },
  agents: {
    title: "An agent working overnight",
    steps: [
      { label: "The shift starts", kind: "message", who: "Schedule, 2:00 AM", text: "Check open orders, stock levels and supplier replies." },
      { label: "The agent reads", kind: "read", fields: [["Late orders", "2"], ["Low stock", "1 item"], ["Replies", "3 new"]] },
      { label: "It sorts the work", kind: "assign", options: ["Handle it", "Ask the owner", "Nothing to do"], pick: 1 },
      { label: "The owner decides", kind: "reply", who: "Owner, 7:10 AM", text: "Yes, send the reorder. Chase the two late ones." },
      { label: "It is done and logged", kind: "doc", name: "Morning brief", rows: ["Reorder sent", "Suppliers chased"], stamp: "Logged" },
    ],
  },
  office: {
    title: "A supplier invoice",
    steps: [
      { label: "Paperwork arrives", kind: "message", who: "Email, supplier", text: "Attached is our invoice for last week's materials." },
      { label: "AI reads it", kind: "read", fields: [["Type", "Supplier bill"], ["Job", "Matched"], ["Order", "Agrees"]] },
      { label: "It is routed", kind: "assign", options: ["Query supplier", "Approval list", "Owner's inbox"], pick: 1 },
      { label: "Supplier is told", kind: "reply", who: "To the supplier", text: "Received and matched to the order. It is waiting on approval." },
      { label: "It is filed", kind: "doc", name: "Payables record", rows: ["Saved to the job", "Due date tracked"], stamp: "Filed" },
    ],
  },
  dispatch: {
    title: "A shift that needs cover",
    steps: [
      { label: "A gap opens", kind: "message", who: "Text, 1:20 PM", text: "I can't make my 6 PM shift tonight." },
      { label: "AI reads it", kind: "read", fields: [["Shift", "6 PM to 2 AM"], ["Site", "On file"], ["Needs", "Certified"]] },
      { label: "Cover is found", kind: "assign", options: ["Over hours", "Free, certified", "Too far away"], pick: 1 },
      { label: "Everyone is told", kind: "reply", who: "To the cover", text: "You are on at 6 PM tonight. Site details are attached." },
      { label: "Records agree", kind: "doc", name: "Shift record", rows: ["Pay updated", "Client billing updated"], stamp: "Matched" },
    ],
  },
  customers: {
    title: "A question after hours",
    steps: [
      { label: "A customer asks", kind: "message", who: "Website, 9:14 PM", text: "Is Saturday open for a party of 40?" },
      { label: "AI reads it", kind: "read", fields: [["Asking", "Availability"], ["Day", "Saturday"], ["Guests", "40"]] },
      { label: "It checks the calendar", kind: "assign", options: ["Morning, taken", "Afternoon, open", "Evening, taken"], pick: 1 },
      { label: "Customer answered", kind: "reply", who: "To the customer", text: "Saturday afternoon is open. I can hold it for you now." },
      { label: "Your team has it", kind: "doc", name: "Booking request", rows: ["Contact saved", "Conversation attached"], stamp: "Held" },
    ],
  },
  services: {
    title: "From being found to being booked",
    steps: [
      { label: "Someone finds you", kind: "message", who: "Website form", text: "We need weekly cleaning for two offices." },
      { label: "AI reads it", kind: "read", fields: [["Source", "Search"], ["Need", "Weekly, 2 sites"], ["Area", "Covered"]] },
      { label: "It is assigned", kind: "assign", options: ["Owner", "Your assistant", "No one"], pick: 1 },
      { label: "Customer confirmed", kind: "reply", who: "To the customer", text: "Thank you. We can walk both offices on Tuesday at 2." },
      { label: "It is on the record", kind: "doc", name: "New customer", rows: ["Where they came from", "What happens next"], stamp: "Tracked" },
    ],
  },
  advertising: {
    title: "From an ad to a booked job",
    steps: [
      { label: "An ad is answered", kind: "message", who: "Search ad", text: "I need a roof inspection before we close on a house." },
      { label: "The lead is read", kind: "read", fields: [["Source", "Search ad"], ["Need", "Inspection"], ["When", "This week"]] },
      { label: "It is assigned", kind: "assign", options: ["Voicemail", "Estimator, today", "Next week"], pick: 1 },
      { label: "Customer confirmed", kind: "reply", who: "To the customer", text: "You are booked for Wednesday at 9. Please send the address." },
      { label: "The ad is judged", kind: "doc", name: "Ad report", rows: ["Which ad brought the call", "Which call became a job"], stamp: "Tracked" },
    ],
  },
  social: {
    title: "From a finished job to a new one",
    steps: [
      { label: "Work gets done", kind: "message", who: "Crew, with photos", text: "Finished the patio today. Photos attached." },
      { label: "It becomes a post", kind: "read", fields: [["Photos", "Picked"], ["Caption", "Written"], ["Approval", "Given"]] },
      { label: "It is scheduled", kind: "assign", options: ["Monday", "Wednesday", "Friday"], pick: 1 },
      { label: "Comments answered", kind: "reply", who: "To a comment", text: "Thank you. We can look at yours this week. Where are you?" },
      { label: "The lead is kept", kind: "doc", name: "New lead", rows: ["Came from the post", "Follow-up set"], stamp: "Saved" },
    ],
  },
  seo: {
    title: "From a search to a call",
    steps: [
      { label: "Someone searches", kind: "message", who: "Search", text: "emergency electrician near me" },
      { label: "Your page answers", kind: "read", fields: [["Service", "Has a page"], ["Area", "Listed"], ["Hours", "Correct"]] },
      { label: "They choose", kind: "assign", options: ["A directory", "Your business", "Out of area"], pick: 1 },
      { label: "The call is answered", kind: "reply", who: "To the caller", text: "Yes, we cover your area. What is happening?" },
      { label: "The search is tracked", kind: "doc", name: "Search report", rows: ["What people searched", "Which pages brought calls"], stamp: "Tracked" },
    ],
  },
  assistants: {
    title: "An assistant running the desk",
    steps: [
      { label: "A call comes in", kind: "message", who: "Phone, 8:05 AM", text: "Something came up. Can we move today's appointment?" },
      { label: "The steps are there", kind: "read", fields: [["Process", "Reschedule"], ["First", "Check calendar"], ["Then", "Confirm in writing"]] },
      { label: "The assistant acts", kind: "assign", options: ["Ask the owner", "Move to Thursday", "Cancel it"], pick: 1 },
      { label: "Customer confirmed", kind: "reply", who: "To the customer", text: "You are moved to Thursday at 11. A reminder will follow." },
      { label: "The day is logged", kind: "doc", name: "Desk log", rows: ["Calendar updated", "Crew told"], stamp: "Closed" },
    ],
  },
  software: {
    title: "A finished job, billed the same day",
    steps: [
      { label: "The job is done", kind: "message", who: "Crew, on site", text: "All finished. The customer signed the work order." },
      { label: "The system records it", kind: "read", fields: [["Hours", "From the clock"], ["Parts", "From the order"], ["Signature", "Attached"]] },
      { label: "It moves on", kind: "assign", options: ["Wait for month end", "Billing, now", "Paper file"], pick: 1 },
      { label: "Customer confirmed", kind: "reply", who: "To the customer", text: "Here is your signed work order. The invoice follows today." },
      { label: "Invoice goes out", kind: "doc", name: "Invoice", rows: ["Built from the job record", "Nothing retyped"], stamp: "Sent" },
    ],
  },
  processes: {
    title: "A question that used to reach the owner",
    steps: [
      { label: "Someone is unsure", kind: "message", who: "New hire, 10:30 AM", text: "A customer wants to cancel late. What do we do?" },
      { label: "The process is found", kind: "read", fields: [["Process", "Late cancel"], ["Rule", "Written down"], ["Who decides", "Office lead"]] },
      { label: "It is assigned", kind: "assign", options: ["The owner", "Office lead", "Nobody"], pick: 1 },
      { label: "Customer confirmed", kind: "reply", who: "To the customer", text: "That is cancelled. Here is how we handle the booking." },
      { label: "The record is kept", kind: "doc", name: "Job record", rows: ["Same steps every time", "Owner not needed"], stamp: "Closed" },
    ],
  },
  // Stage 44 — one per AI use-case page.
  officeAssistant: {
    title: "A missing certificate",
    steps: [
      { label: "Someone asks", kind: "message", who: "Project lead, 8:20 AM", text: "Do we have the insurance certificate for Monday's subcontractor?" },
      { label: "AI looks it up", kind: "read", fields: [["File", "Found"], ["Expires", "This Friday"], ["Job", "Starts Monday"]] },
      { label: "It picks the next step", kind: "assign", options: ["Do nothing", "Ask for a new one", "Cancel the job"], pick: 1 },
      { label: "The request goes out", kind: "reply", who: "To the subcontractor", text: "Your certificate expires Friday. Please send the new one before Monday." },
      { label: "It is filed", kind: "doc", name: "Subcontractor file", rows: ["New certificate saved", "Project lead told"], stamp: "Filed" },
    ],
  },
  appointments: {
    title: "An evening inquiry",
    steps: [
      { label: "An inquiry arrives", kind: "message", who: "Website form, 7:48 PM", text: "We need a quote to repaint our storefront." },
      { label: "AI asks and reads", kind: "read", fields: [["Job", "Exterior paint"], ["Area", "Covered"], ["Visit", "45 minutes"]] },
      { label: "It finds a time", kind: "assign", options: ["Tuesday, full", "Wednesday at 3", "Next month"], pick: 1 },
      { label: "Customer confirmed", kind: "reply", who: "To the customer", text: "You are booked for Wednesday at 3. Our estimator will meet you there." },
      { label: "Your team has it", kind: "doc", name: "Appointment", rows: ["On the calendar", "Conversation attached"], stamp: "Booked" },
    ],
  },
  medical: {
    title: "A visit that has to move",
    steps: [
      { label: "A patient writes", kind: "message", who: "Text, 12:10 PM", text: "I can't make my cleaning tomorrow. Is there anything next week?" },
      { label: "AI reads it", kind: "read", fields: [["Request", "Move visit"], ["Visit type", "Cleaning"], ["Length", "One hour"]] },
      { label: "It checks the rules", kind: "assign", options: ["Monday, no room", "Tuesday at 10", "Friday, closed"], pick: 1 },
      { label: "Patient confirmed", kind: "reply", who: "To the patient", text: "You are moved to Tuesday at 10. Tomorrow's visit is cancelled." },
      { label: "The desk is current", kind: "doc", name: "Practice schedule", rows: ["New visit added", "Tomorrow's time reopened"], stamp: "Updated" },
    ],
  },
  reminders: {
    title: "A reminder that gets an answer",
    steps: [
      { label: "A reminder goes out", kind: "message", who: "Text to a patient", text: "You have a visit tomorrow at 9:30. Can you make it?" },
      { label: "AI reads the reply", kind: "read", fields: [["Reply", "\"Yes, see you\""], ["Meaning", "Confirmed"], ["Question", "None"]] },
      { label: "The schedule updates", kind: "assign", options: ["No answer", "Confirmed", "Needs new time"], pick: 1 },
      { label: "The patient is told", kind: "reply", who: "To the patient", text: "Thank you, you are confirmed. Please arrive ten minutes early." },
      { label: "The day is ready", kind: "doc", name: "Tomorrow's list", rows: ["Who has confirmed", "Who needs a call"], stamp: "Ready" },
    ],
  },
  followUp: {
    title: "A lead that went quiet",
    steps: [
      { label: "A lead comes in", kind: "message", who: "Web form, Monday", text: "How soon could you replace a garage door?" },
      { label: "AI answers and qualifies", kind: "read", fields: [["Need", "Replacement"], ["Area", "Covered"], ["Reply", "None yet"]] },
      { label: "It decides what's next", kind: "assign", options: ["Drop it", "Try again Wednesday", "Wait a month"], pick: 1 },
      { label: "It follows up", kind: "reply", who: "To the lead, Wednesday", text: "Still need that garage door? We can measure it Thursday at 1." },
      { label: "The lead is booked", kind: "doc", name: "Lead record", rows: ["Visit set for Thursday", "Every message kept"], stamp: "Booked" },
    ],
  },
  adAutomation: {
    title: "An ad that stopped working",
    steps: [
      { label: "An ad falls behind", kind: "message", who: "Ad check, 11:00 AM", text: "The spring offer ad is getting clicks but no calls." },
      { label: "AI compares them", kind: "read", fields: [["Clicks", "Steady"], ["Calls", "None"], ["Limit", "In budget"]] },
      { label: "It acts on the rules", kind: "assign", options: ["Leave it on", "Pause it", "Raise budget"], pick: 1 },
      { label: "A new ad is approved", kind: "reply", who: "Owner, by text", text: "Yes, run the new one with the before and after photos." },
      { label: "The replacement is live", kind: "doc", name: "Change log", rows: ["Old ad paused", "New ad running"], stamp: "Live" },
    ],
  },
  socialAutomation: {
    title: "A week of posts",
    steps: [
      { label: "Photos come in", kind: "message", who: "Crew lead, with photos", text: "New deck is finished. Four pictures attached." },
      { label: "AI writes the posts", kind: "read", fields: [["Posts", "3 drafted"], ["Voice", "Yours"], ["Photos", "Matched"]] },
      { label: "The owner approves", kind: "assign", options: ["Drop all", "Approve two", "Start again"], pick: 1 },
      { label: "A comment is answered", kind: "reply", who: "To a comment", text: "Yes, we work in your town. Shall we send you a message?" },
      { label: "The inquiry is passed on", kind: "doc", name: "New lead", rows: ["Came from the deck post", "Sent to your team"], stamp: "Saved" },
    ],
  },
});

export type ScenarioKey = keyof typeof SCENARIOS;
