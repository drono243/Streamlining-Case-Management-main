export type CaseStatus = "Active" | "Pending" | "Closed";
export type CaseType = "Corporate" | "Litigation" | "Employment" | "Real Estate" | "IP";
export type Priority = "High" | "Medium" | "Low";
export type EventType = "Hearing" | "Deadline" | "Meeting" | "Task";

const atNoon = (date: Date) =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate(), 12).toISOString().slice(0, 10);
export const relativeDate = (days: number) => {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return atNoon(date);
};
export const formatDate = (date: string) =>
  new Date(`${date}T12:00:00`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });

export interface LegalCase {
  id: string;
  title: string;
  clientId: string;
  client: string;
  type: CaseType;
  status: CaseStatus;
  priority: Priority;
  attorney: string;
  court: string;
  filingDate: string;
  nextHearing: string | null;
  nextEvent: string;
  description: string;
  updated: string;
}

export interface Client {
  id: string;
  name: string;
  contact: string;
  email: string;
  phone: string;
  matters: number;
  status: "Active" | "Inactive";
  address: string;
}

export interface CalendarEvent {
  id: number;
  title: string;
  date: string;
  time: string;
  type: EventType;
  caseId?: string;
  location: string;
}

export interface LegalTask {
  id: number;
  title: string;
  caseId: string;
  case: string;
  assignee: string;
  dueDate: string;
  due: string;
  priority: Priority;
  status: "Open" | "In progress" | "Completed";
  done: boolean;
  overdue?: boolean;
}

export interface Reminder {
  id: number;
  caseId: string;
  clientId: string;
  type: "Upcoming hearing" | "Court deadline" | "Pending documents" | "Client follow-up";
  scheduledAt: string;
  channel: "WhatsApp" | "Email";
  status: "Scheduled" | "Demo" | "Sent" | "Failed";
  message: string;
}

export const clients: Client[] = [
  {
    id: "CL-001",
    name: "Meridian Labs",
    contact: "Dana Walsh",
    email: "dana@meridianlabs.com",
    phone: "+1 (415) 555-0182",
    matters: 1,
    status: "Active",
    address: "410 Mission Street, San Francisco, CA",
  },
  {
    id: "CL-002",
    name: "Apex Retail Group",
    contact: "Marcus Bell",
    email: "marcus@apexretail.com",
    phone: "+1 (312) 555-0147",
    matters: 1,
    status: "Active",
    address: "225 W Wacker Drive, Chicago, IL",
  },
  {
    id: "CL-003",
    name: "Elena Chen",
    contact: "Elena Chen",
    email: "elena.chen@example.com",
    phone: "+1 (646) 555-0109",
    matters: 1,
    status: "Active",
    address: "82 Franklin Street, New York, NY",
  },
  {
    id: "CL-004",
    name: "Harbor Point LLC",
    contact: "Sofia Torres",
    email: "sofia@harborpoint.com",
    phone: "+1 (617) 555-0164",
    matters: 1,
    status: "Active",
    address: "17 Harbor Way, Boston, MA",
  },
  {
    id: "CL-005",
    name: "Orion Foods",
    contact: "Theo Martin",
    email: "theo@orionfoods.com",
    phone: "+1 (206) 555-0193",
    matters: 2,
    status: "Active",
    address: "903 Pine Street, Seattle, WA",
  },
  {
    id: "CL-006",
    name: "James Parker",
    contact: "James Parker",
    email: "j.parker@example.com",
    phone: "+1 (202) 555-0138",
    matters: 1,
    status: "Inactive",
    address: "1440 K Street NW, Washington, DC",
  },
];

export const cases: LegalCase[] = [
  {
    id: "CM-2026-041",
    title: "Meridian Labs v. Northstar",
    clientId: "CL-001",
    client: "Meridian Labs",
    type: "Litigation",
    status: "Active",
    priority: "High",
    attorney: "Alex Morgan",
    court: "San Francisco Superior Court",
    filingDate: relativeDate(-46),
    nextHearing: relativeDate(4),
    nextEvent: `Hearing · ${formatDate(relativeDate(4))}`,
    description:
      "Commercial dispute concerning software licensing obligations and alleged breach of contract.",
    updated: "Today, 9:42 AM",
  },
  {
    id: "CM-2026-038",
    title: "Apex Retail Acquisition",
    clientId: "CL-002",
    client: "Apex Retail Group",
    type: "Corporate",
    status: "Active",
    priority: "High",
    attorney: "Priya Shah",
    court: "Delaware Court of Chancery",
    filingDate: relativeDate(-35),
    nextHearing: relativeDate(18),
    nextEvent: `Deadline · ${formatDate(relativeDate(7))}`,
    description:
      "Legal due diligence and closing support for the acquisition of Westbridge Retail.",
    updated: "Yesterday, 4:18 PM",
  },
  {
    id: "CM-2026-032",
    title: "Chen Employment Agreement",
    clientId: "CL-003",
    client: "Elena Chen",
    type: "Employment",
    status: "Pending",
    priority: "Medium",
    attorney: "Alex Morgan",
    court: "Not applicable",
    filingDate: relativeDate(-21),
    nextHearing: null,
    nextEvent: `Client meeting · ${formatDate(relativeDate(9))}`,
    description:
      "Executive employment agreement review, negotiation, and restrictive covenant analysis.",
    updated: "2 days ago",
  },
  {
    id: "CM-2026-027",
    title: "Harbor Point Lease Review",
    clientId: "CL-004",
    client: "Harbor Point LLC",
    type: "Real Estate",
    status: "Active",
    priority: "Medium",
    attorney: "Jordan Lee",
    court: "Suffolk County Land Court",
    filingDate: relativeDate(-62),
    nextHearing: relativeDate(24),
    nextEvent: `Deadline · ${formatDate(relativeDate(12))}`,
    description: "Review and negotiation of a commercial waterfront property lease.",
    updated: "3 days ago",
  },
  {
    id: "CM-2026-019",
    title: "Orion Trademark Portfolio",
    clientId: "CL-005",
    client: "Orion Foods",
    type: "IP",
    status: "Pending",
    priority: "Low",
    attorney: "Priya Shah",
    court: "USPTO Trademark Trial and Appeal Board",
    filingDate: relativeDate(-88),
    nextHearing: null,
    nextEvent: `Strategy meeting · ${formatDate(relativeDate(16))}`,
    description: "Portfolio audit and renewal strategy for domestic food and beverage marks.",
    updated: "4 days ago",
  },
  {
    id: "CM-2026-014",
    title: "Orion Distribution Dispute",
    clientId: "CL-005",
    client: "Orion Foods",
    type: "Litigation",
    status: "Active",
    priority: "High",
    attorney: "Jordan Lee",
    court: "King County Superior Court",
    filingDate: relativeDate(-29),
    nextHearing: relativeDate(21),
    nextEvent: `Hearing · ${formatDate(relativeDate(21))}`,
    description:
      "Distribution agreement dispute involving territorial exclusivity and unpaid invoices.",
    updated: "5 days ago",
  },
  {
    id: "CM-2025-112",
    title: "Parker Settlement",
    clientId: "CL-006",
    client: "James Parker",
    type: "Litigation",
    status: "Closed",
    priority: "Low",
    attorney: "Jordan Lee",
    court: "District of Columbia Superior Court",
    filingDate: relativeDate(-190),
    nextHearing: null,
    nextEvent: "Closed",
    description:
      "Resolved civil settlement matter. Final releases and payment confirmation received.",
    updated: "Jan 28, 2026",
  },
];

export const calendarEvents: CalendarEvent[] = [
  {
    id: 1,
    title: "Meridian preliminary hearing",
    date: relativeDate(4),
    time: "9:30 AM",
    type: "Hearing",
    caseId: "CM-2026-041",
    location: "San Francisco Superior Court, Room 4B",
  },
  {
    id: 2,
    title: "Apex due diligence closes",
    date: relativeDate(7),
    time: "5:00 PM",
    type: "Deadline",
    caseId: "CM-2026-038",
    location: "Secure deal room",
  },
  {
    id: 3,
    title: "Chen agreement review",
    date: relativeDate(9),
    time: "11:00 AM",
    type: "Meeting",
    caseId: "CM-2026-032",
    location: "Video conference",
  },
  {
    id: 4,
    title: "Harbor lease comments due",
    date: relativeDate(12),
    time: "3:00 PM",
    type: "Deadline",
    caseId: "CM-2026-027",
    location: "E-filing portal",
  },
  {
    id: 5,
    title: "Orion trademark strategy",
    date: relativeDate(16),
    time: "1:30 PM",
    type: "Meeting",
    caseId: "CM-2026-019",
    location: "Conference Room A",
  },
  {
    id: 6,
    title: "Apex status hearing",
    date: relativeDate(18),
    time: "10:00 AM",
    type: "Hearing",
    caseId: "CM-2026-038",
    location: "Delaware Court of Chancery",
  },
  {
    id: 7,
    title: "Orion distribution hearing",
    date: relativeDate(21),
    time: "10:30 AM",
    type: "Hearing",
    caseId: "CM-2026-014",
    location: "King County Superior Court",
  },
  {
    id: 8,
    title: "File Meridian witness list",
    date: relativeDate(2),
    time: "4:00 PM",
    type: "Task",
    caseId: "CM-2026-041",
    location: "Internal",
  },
  {
    id: 9,
    title: "Harbor lease hearing",
    date: relativeDate(24),
    time: "9:00 AM",
    type: "Hearing",
    caseId: "CM-2026-027",
    location: "Suffolk County Land Court",
  },
];

export const documents = [
  {
    id: "DOC-001",
    name: "Motion for Summary Judgment.pdf",
    caseId: "CM-2026-041",
    case: "Meridian Labs v. Northstar",
    type: "PDF",
    category: "Court filing",
    modified: formatDate(relativeDate(-1)),
    size: "2.4 MB",
  },
  {
    id: "DOC-002",
    name: "Acquisition Checklist.docx",
    caseId: "CM-2026-038",
    case: "Apex Retail Acquisition",
    type: "DOCX",
    category: "Working document",
    modified: formatDate(relativeDate(-2)),
    size: "840 KB",
  },
  {
    id: "DOC-003",
    name: "Employment Agreement v3.pdf",
    caseId: "CM-2026-032",
    case: "Chen Employment Agreement",
    type: "PDF",
    category: "Contract",
    modified: formatDate(relativeDate(-3)),
    size: "1.1 MB",
  },
  {
    id: "DOC-004",
    name: "Commercial Lease Comments.docx",
    caseId: "CM-2026-027",
    case: "Harbor Point Lease Review",
    type: "DOCX",
    category: "Contract",
    modified: formatDate(relativeDate(-5)),
    size: "672 KB",
  },
  {
    id: "DOC-005",
    name: "Trademark Portfolio.xlsx",
    caseId: "CM-2026-019",
    case: "Orion Trademark Portfolio",
    type: "XLSX",
    category: "Evidence",
    modified: formatDate(relativeDate(-7)),
    size: "326 KB",
  },
  {
    id: "DOC-006",
    name: "Distribution Agreement.pdf",
    caseId: "CM-2026-014",
    case: "Orion Distribution Dispute",
    type: "PDF",
    category: "Evidence",
    modified: formatDate(relativeDate(-8)),
    size: "3.2 MB",
  },
];

export const tasks: LegalTask[] = [
  {
    id: 1,
    title: "File Meridian witness list",
    caseId: "CM-2026-041",
    case: "Meridian Labs v. Northstar",
    assignee: "Alex Morgan",
    dueDate: relativeDate(2),
    due: formatDate(relativeDate(2)),
    priority: "High",
    status: "In progress",
    done: false,
  },
  {
    id: 2,
    title: "Finalize Apex disclosure schedules",
    caseId: "CM-2026-038",
    case: "Apex Retail Acquisition",
    assignee: "Priya Shah",
    dueDate: relativeDate(5),
    due: formatDate(relativeDate(5)),
    priority: "High",
    status: "Open",
    done: false,
  },
  {
    id: 3,
    title: "Send revised agreement to client",
    caseId: "CM-2026-032",
    case: "Chen Employment Agreement",
    assignee: "Alex Morgan",
    dueDate: relativeDate(8),
    due: formatDate(relativeDate(8)),
    priority: "Medium",
    status: "Open",
    done: false,
  },
  {
    id: 4,
    title: "File notice of representation",
    caseId: "CM-2026-027",
    case: "Harbor Point Lease Review",
    assignee: "Jordan Lee",
    dueDate: relativeDate(-1),
    due: formatDate(relativeDate(-1)),
    priority: "High",
    status: "Open",
    done: false,
    overdue: true,
  },
  {
    id: 5,
    title: "Archive Parker matter documents",
    caseId: "CM-2025-112",
    case: "Parker Settlement",
    assignee: "Jordan Lee",
    dueDate: relativeDate(-12),
    due: formatDate(relativeDate(-12)),
    priority: "Low",
    status: "Completed",
    done: true,
  },
];

const hearingMessage = (client: string, caseId: string, day: number, court: string) =>
  `Hello ${client}, this is a reminder that your hearing for case ${caseId} is scheduled for ${formatDate(relativeDate(day))} at 9:30 AM at ${court}. Please contact your lawyer if you need assistance.`;
export const reminders: Reminder[] = [
  {
    id: 1,
    caseId: "CM-2026-041",
    clientId: "CL-001",
    type: "Upcoming hearing",
    scheduledAt: `${relativeDate(2)} 09:00`,
    channel: "WhatsApp",
    status: "Scheduled",
    message: hearingMessage("Dana Walsh", "CM-2026-041", 4, "San Francisco Superior Court"),
  },
  {
    id: 2,
    caseId: "CM-2026-038",
    clientId: "CL-002",
    type: "Court deadline",
    scheduledAt: `${relativeDate(5)} 14:00`,
    channel: "WhatsApp",
    status: "Demo",
    message:
      "Hello Marcus, this is a demo reminder that the Apex due diligence deadline is approaching. Please contact Priya Shah with any questions.",
  },
  {
    id: 3,
    caseId: "CM-2026-032",
    clientId: "CL-003",
    type: "Client follow-up",
    scheduledAt: `${relativeDate(7)} 10:00`,
    channel: "Email",
    status: "Scheduled",
    message: "Hello Elena, this is a reminder about your upcoming employment agreement review.",
  },
  {
    id: 4,
    caseId: "CM-2026-027",
    clientId: "CL-004",
    type: "Pending documents",
    scheduledAt: `${relativeDate(-2)} 11:00`,
    channel: "WhatsApp",
    status: "Failed",
    message: "Hello Sofia, please provide the outstanding property exhibits for your lease review.",
  },
];

export const communications = [
  {
    id: 1,
    caseId: "CM-2026-041",
    clientId: "CL-001",
    date: formatDate(relativeDate(-3)),
    channel: "Email",
    direction: "Outgoing",
    summary: "Sent hearing preparation checklist to Dana Walsh.",
  },
  {
    id: 2,
    caseId: "CM-2026-041",
    clientId: "CL-001",
    date: formatDate(relativeDate(-6)),
    channel: "Phone",
    direction: "Incoming",
    summary: "Client confirmed witness availability.",
  },
  {
    id: 3,
    caseId: "CM-2026-038",
    clientId: "CL-002",
    date: formatDate(relativeDate(-2)),
    channel: "Email",
    direction: "Outgoing",
    summary: "Shared revised acquisition disclosure schedule.",
  },
  {
    id: 4,
    caseId: "CM-2026-032",
    clientId: "CL-003",
    date: formatDate(relativeDate(-1)),
    channel: "WhatsApp",
    direction: "Demo",
    summary: "Simulated meeting confirmation reminder.",
  },
  {
    id: 5,
    caseId: "CM-2026-027",
    clientId: "CL-004",
    date: formatDate(relativeDate(-4)),
    channel: "Phone",
    direction: "Outgoing",
    summary: "Discussed outstanding lease exhibits.",
  },
];

export const activity = [
  {
    id: 1,
    caseId: "CM-2026-041",
    date: "Today, 9:42 AM",
    title: "Document reviewed",
    detail: "Alex Morgan reviewed the motion for summary judgment.",
  },
  {
    id: 2,
    caseId: "CM-2026-041",
    date: "Yesterday",
    title: "Hearing updated",
    detail: "Preliminary hearing time confirmed for 9:30 AM.",
  },
  {
    id: 3,
    caseId: "CM-2026-038",
    date: "Yesterday",
    title: "Task assigned",
    detail: "Disclosure schedules assigned to Priya Shah.",
  },
  {
    id: 4,
    caseId: "CM-2026-032",
    date: "2 days ago",
    title: "Client communication",
    detail: "Revised agreement sent to Elena Chen.",
  },
  {
    id: 5,
    caseId: "CM-2026-027",
    date: "3 days ago",
    title: "Deadline added",
    detail: "Lease comment deadline added to calendar.",
  },
  {
    id: 6,
    caseId: "CM-2026-014",
    date: "5 days ago",
    title: "Court notice received",
    detail: "Distribution hearing date entered.",
  },
];

export const notifications = [
  {
    id: 1,
    type: "Hearing",
    title: "Hearing approaching",
    detail: `Meridian preliminary hearing is on ${formatDate(relativeDate(4))}.`,
    time: "12 minutes ago",
    unread: true,
  },
  {
    id: 2,
    type: "Deadline",
    title: "Deadline approaching",
    detail: `Apex due diligence closes on ${formatDate(relativeDate(7))}.`,
    time: "1 hour ago",
    unread: true,
  },
  {
    id: 3,
    type: "Task",
    title: "Task overdue",
    detail: "Harbor Point notice of representation is explicitly overdue.",
    time: "Yesterday",
    unread: true,
  },
  {
    id: 4,
    type: "Reminder",
    title: "Reminder delivery failed",
    detail: "Demo WhatsApp reminder for Harbor Point requires attention.",
    time: "Yesterday",
    unread: false,
  },
  {
    id: 5,
    type: "Communication",
    title: "Client communication",
    detail: "Elena Chen confirmed receipt of the revised agreement.",
    time: "2 days ago",
    unread: false,
  },
];
