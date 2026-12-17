export interface LegalSection {
  title: string;
  subsections?: { title: string; content: string }[];
  paragraphs?: string[];
  listItems?: string[];
}

export interface LegalDocument {
  id: "privacy" | "terms" | "cookies";
  title: string;
  lastUpdated: string;
  intro: string;
  sections: LegalSection[];
  contactEmail: string;
}

export const PRIVACY_POLICY: LegalDocument = {
  id: "privacy",
  title: "Privacy Policy",
  lastUpdated: "17 Dec 2026",
  intro:
    'Welcome to ScalePods ("we" or "us"). This Privacy Policy is designed to help you understand how we collect, use, disclose, and safeguard your personal information when you use our website and related services.',
  contactEmail: "info@scalepods.tech",
  sections: [
    {
      title: "1. Information We Collect",
      subsections: [
        {
          title: "1.1 Personal Information",
          content:
            "We may collect personal information, such as your name, email address, and other contact details when you voluntarily provide it to us, such as when you register for an account, subscribe to newsletters, or contact us through the website.",
        },
        {
          title: "1.2 First-Party Usage & Analytics Information",
          content:
            "Nothing is recorded before you respond to our cookie banner. If you choose 'Accept necessary', we count page visits, clicks, scroll depth, and visible time using a temporary in-memory tab ID with no visitor, user, or workspace identifier. If you choose 'Accept all', we also recognise your browser via host-only cookies and link activity to your signed-in account and workspace. We never record IP addresses, typed values, screen recordings, query strings, tokens, or email addresses in analytics, and we delete analytics events older than 180 days.",
        },
      ],
    },
    {
      title: "2. How We Use Your Information",
      paragraphs: ["We use the collected information for various purposes, including:"],
      listItems: [
        "Providing and maintaining the website and talent intelligence services",
        "Communicating with you about your account, candidate workflows, and platform updates",
        "Sending newsletters, promotional materials, and other information you request",
        "Analyzing platform usage to improve screening accuracy and user experience",
      ],
    },
    {
      title: "3. Sharing Your Information",
      paragraphs: [
        "We do not sell, trade, or otherwise transfer your personal information to third parties without your consent, except as described in this Privacy Policy. We may share information with trusted third-party service providers who assist us in operating our website or conducting our business.",
      ],
    },
    {
      title: "4. Cookies and Similar Technologies",
      paragraphs: [
        "We use strictly necessary authentication cookies to keep you signed in, plus a host-only consent cookie (hire_consent) that stores your choice for 180 days. Under 'Accept necessary', no analytics identifier cookies are set and usage is counted anonymously per tab. Under 'Accept all', we set host-only httpOnly cookies (hire_vid for 180 days and hire_sid for 30 minutes renewed on activity) to recognise your browser across visits. You can change your choice at any time using the 'Manage cookies' link in the footer or your account sidebar. See our Cookie Policy (/cookies) for full details.",
      ],
    },
    {
      title: "5. Your Choices",
      paragraphs: [
        "You can manage your communication preferences by unsubscribing from newsletters or adjusting your account settings. You may also contact us to update or delete your personal information.",
      ],
    },
    {
      title: "6. Security",
      paragraphs: [
        "We take reasonable measures to protect the security of your personal information. However, no method of transmission over the internet or electronic storage is completely secure. Therefore, we cannot guarantee absolute security.",
      ],
    },
    {
      title: "7. Children's Privacy",
      paragraphs: [
        "Our website is not directed to individuals under the age of 18. If you become aware that a child has provided us with personal information, please contact us, and we will take steps to remove such information.",
      ],
    },
    {
      title: "8. Changes to This Privacy Policy",
      paragraphs: [
        "We may update this Privacy Policy periodically. We will notify you of any changes by posting the new Privacy Policy on this page. Your continued use of the website after such modifications will constitute your acknowledgment of the modified Privacy Policy.",
      ],
    },
    {
      title: "9. Google Workspace API User Data & Limited Use Policy",
      paragraphs: [
        "ScalePods' use and transfer to any other app of information received from Google APIs will adhere to the Google API Services User Data Policy, including the Limited Use requirements.",
        "The use of raw or derived user data received from Workspace APIs will adhere to the Google User Data Policy, including the Limited Use requirements.",
      ],
      listItems: [
        "Purpose & Minimization: ScalePods requests the narrowest scopes necessary: (1) https://www.googleapis.com/auth/calendar.events solely to check interviewer availability and schedule candidate interview appointments, and (2) https://www.googleapis.com/auth/gmail.send solely to dispatch candidate communications, invitations, reminders, and offer letters explicitly initiated by hiring teams.",
        "No Mailbox Reading or Harvesting: ScalePods does NOT access, read, search, index, store, or delete existing emails in your inbox or mailbox folders. The application only transmits outbound emails explicitly created or approved by the recruiter.",
        "Prohibition on AI/ML Training: In strict compliance with Google Workspace API Limited Use requirements, raw, aggregated, or derived data obtained from Google Workspace APIs is NEVER transferred, shared, sold, or used to train, retrain, or improve foundational, generalized, or third-party machine learning (ML) or artificial intelligence (AI) models.",
        "Data Isolation & Control: Google OAuth access tokens and credentials are encrypted at rest (AES-256) and in transit, isolated per organization via strict Row-Level Security, and are never shared across accounts or with unapproved third parties. Recruiters can revoke Google access at any time through their ScalePods settings or Google account security page.",
      ],
    },
    {
      title: "10. Contact Us",
      paragraphs: [
        "If you have any questions about this Privacy Policy or our data practices, please contact us at info@scalepods.tech.",
      ],
    },
  ],
};

export const TERMS_OF_SERVICE: LegalDocument = {
  id: "terms",
  title: "Terms of Service",
  lastUpdated: "24 Oct 2026",
  intro:
    'Welcome to ScalePods ("we" or "us"). These Terms of Service govern your access to and use of ScalePods, our website, autonomous AI workflow automation pods, candidate screening tools, and related SaaS services.',
  contactEmail: "info@scalepods.tech",
  sections: [
    {
      title: "1. Acceptance of Terms",
      paragraphs: [
        "By accessing, registering for, or using the ScalePods platform, you agree to be bound by these Terms of Service and our Privacy Policy. If you do not agree to these terms, you must not access or use our services.",
      ],
    },
    {
      title: "2. Description of Services",
      paragraphs: [
        "ScalePods provides autonomous Agentic AI talent infrastructure, candidate resume evaluation, structured interview pipelines, and enterprise automation tools. We reserve the right to modify, enhance, or discontinue any feature with reasonable notice.",
      ],
    },
    {
      title: "3. User Accounts and Security",
      paragraphs: [
        "To access recruiter and hiring features, you must register for an account using accurate, current, and complete information. You are responsible for safeguarding your credentials and for all activities that occur under your account.",
      ],
    },
    {
      title: "4. Acceptable Use",
      paragraphs: [
        "You agree not to use the platform for any unlawful purpose, to transmit malicious code, to reverse engineer any part of the service, or to process candidate data in violation of applicable labor laws, non-discrimination regulations, or data protection laws.",
      ],
    },
    {
      title: "5. Subscriptions and Payments",
      paragraphs: [
        "Certain features require paid subscriptions (e.g., Basic, Growth, Enterprise). Billing occurs on a recurring basis via our authorized payment partners (such as Razorpay). Subscriptions renew automatically unless canceled prior to the renewal date.",
      ],
    },
    {
      title: "6. Customer and Candidate Data",
      paragraphs: [
        "You retain all ownership rights to resumes, candidate records, and proprietary data uploaded to ScalePods. By using our services, you grant ScalePods a limited license to process this data solely to provide automated screening, scoring, and workflow services in accordance with our Privacy Policy.",
      ],
    },
    {
      title: "7. Intellectual Property",
      paragraphs: [
        "All software, algorithms, designs, trademarks, and documentation related to ScalePods remain the exclusive intellectual property of ScalePods AI Infrastructure. You may not copy, modify, distribute, or create derivative works without prior written consent.",
      ],
    },
    {
      title: "8. Limitation of Liability",
      paragraphs: [
        'The services and AI-generated assessments are provided on an "as is" and "as available" basis as decision-support tools. In no event shall ScalePods be liable for indirect, incidental, special, consequential, or punitive damages.',
      ],
    },
    {
      title: "9. Termination",
      paragraphs: [
        "We reserve the right to suspend or terminate your account if you violate these Terms of Service. Upon termination, your right to use the service will immediately cease.",
      ],
    },
    {
      title: "10. Contact Us",
      paragraphs: [
        "If you have any questions about these Terms of Service, please contact us at info@scalepods.tech.",
      ],
    },
  ],
};

export const COOKIE_POLICY: LegalDocument = {
  id: "cookies",
  title: "Cookie Policy",
  lastUpdated: "17 Dec 2026",
  intro:
    "This Cookie Policy explains how ScalePods Hiring SaaS (scalepods.tech) uses host-only first-party cookies and first-party product analytics, and how you can manage your preferences at any time.",
  contactEmail: "info@scalepods.tech",
  sections: [
    {
      title: "1. Host-Only Isolation",
      paragraphs: [
        "All cookies set by this application are strictly host-only on scalepods.tech (no Domain attribute is ever set), with Path=/, SameSite=Lax, and Secure on HTTPS. They are never shared with sibling subdomains or third-party trackers.",
      ],
    },
    {
      title: "2. Cookies We Set",
      listItems: [
        "Authentication cookies (sb-*): Strictly necessary to keep you signed in to your ScalePods Hiring account.",
        "hire_consent (180 days): Stores your cookie preference ('v1a1' for Accept all, 'v1a0' for Accept necessary).",
        "hire_vid (180 days, httpOnly): Set ONLY if you choose 'Accept all'. A random UUID used to recognise your browser across visits.",
        "hire_sid (30 minutes, httpOnly, renewed on activity): Set ONLY if you choose 'Accept all'. A random UUID representing your active session.",
      ],
    },
    {
      title: "3. What Is Recorded Under Each Choice",
      subsections: [
        {
          title: "Before you choose",
          content: "Nothing is recorded and no analytics cookies are set.",
        },
        {
          title: "Accept necessary (anonymous counting)",
          content:
            "We record page views (with outside referrer host), clicks (and dead/rage click flags), scroll depth, and visible time on page using a random visit ID held in your tab's memory only. No visitor ID, session ID, user ID, or workspace ID is stored, and any existing hire_vid / hire_sid cookies are deleted.",
        },
        {
          title: "Accept all",
          content:
            "Records the same interaction events plus your browser visitor ID (hire_vid), session ID (hire_sid), and, when signed in, your user ID and workspace/account ID.",
        },
      ],
    },
    {
      title: "4. What We Never Collect",
      listItems: [
        "IP addresses (never stored in analytics tables or logs)",
        "Typed values, form inputs, passwords, or table/private text",
        "Screen recordings or session replays",
        "Query strings, auth tokens, or email addresses in URLs or click labels (IDs and tokens in paths are replaced with ':id')",
      ],
    },
    {
      title: "5. Retention & Managing Your Choices",
      paragraphs: [
        "Analytics events older than 180 days are automatically deleted. You can reopen the cookie banner and switch between 'Accept necessary' and 'Accept all' at any time via the 'Manage cookies' link in the public footer or the signed-in sidebar.",
      ],
    },
  ],
};
