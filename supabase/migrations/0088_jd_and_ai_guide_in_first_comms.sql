-- Migration 0088: Include Job Description (JD) and AI Interview Guide in first communications.
-- 1. Update WhatsApp templates (interview_invite_v1 and ai_interview_invite_v1) to match the
--    Meta-approved template bodies with JD and AI Interview Guide links.
-- 2. Update Email template (interview_invite) to include the {{job_description}} card.

update public.notification_templates
set
  meta_template_name = 'interview_invite_v1',
  body_html = 'Hi {{1}}, congratulations on moving forward for the {{2}} role at {{3}}!

Please book your interview slot using this link:
{{4}}

You can review the Job Description before your interview here:
{{5}}

We look forward to speaking with you.',
  updated_at = now()
where stage = 'interview_invite'
  and channel = 'whatsapp'
  and account_id is null;

update public.notification_templates
set
  meta_template_name = 'ai_interview_invite_v1',
  body_html = 'Hi {{1}}, congratulations on moving forward for the {{2}} role at {{3}}!

You have been invited to complete your AI-powered interview. Please access your interview room here:
{{4}}

Before starting, please review the Job Description and our AI Interview Guide:
Job Description: {{5}}
Video Guide: {{6}}
PDF Guide: {{7}}

This link is valid for 5 days. You will need a laptop or desktop PC, quiet environment, camera, and microphone. Best of luck!',
  updated_at = now()
where stage = 'ai_interview_invite'
  and channel = 'whatsapp'
  and account_id is null;

update public.notification_templates
set
  subject = 'Interview Invitation: {{job_title}} - {{candidate_name}} | {{company_name}}',
  body_html = '<div style="background:#f5f7fb;padding:24px 12px;font-family:Arial,Helvetica,sans-serif;"><table role="presentation" align="center" width="100%" cellpadding="0" cellspacing="0" style="max-width:620px;background:#10274a;border-radius:24px;"><tr><td style="padding:40px 40px 36px;"><div style="text-align:center;margin-bottom:28px;"><img src="https://fvjsaourhzzyvvzrgwan.supabase.co/storage/v1/object/public/Logo''s/2125980a-scalepods-logo-white.png" alt="ScalePods" height="48" style="height:48px;border:0;"><h1 style="margin:12px 0 0;font-size:22px;color:#e6ebf5;">Congratulations! You''re Selected for the Interview Round</h1></div><p style="margin:0 0 16px;font-size:16px;line-height:1.6;color:#ffffff;">Hi <strong>{{candidate_first_name}}</strong>,</p><p style="margin:0 0 16px;font-size:16px;line-height:1.6;color:#e6ebf5;">Congratulations! You have successfully been selected for the <strong>interview round</strong> for the <strong>{{job_title}}</strong> role at <strong>{{company_name}}</strong>.</p><p style="margin:0 0 16px;font-size:16px;line-height:1.6;color:#e6ebf5;">Please select a convenient date and time slot for your interview using the button below:</p><table role="presentation" align="center" cellpadding="0" cellspacing="0" style="margin:28px auto;"><tr><td style="background:#22c55e;border-radius:10px;"><a href="{{booking_link}}" style="display:inline-block;padding:16px 36px;font-size:17px;font-weight:bold;color:#0b2540;text-decoration:none;">Book Interview Slot</a></td></tr></table><div style="background:#0a1b2e;border-left:4px solid #38bdf8;border-radius:8px;padding:18px 22px;margin:24px 0;font-size:14px;line-height:1.65;color:#e6ebf5;"><p style="margin:0 0 10px;font-size:15px;font-weight:bold;color:#ffffff;">Job Description — {{job_title}}</p><div>{{job_description}}</div></div><div style="background:#0a1b2e;border-left:4px solid #22c55e;border-radius:8px;padding:16px 20px;margin:24px 0;font-size:15px;line-height:1.6;color:#e6ebf5;">If you face any issues while booking or have questions, please feel free to reach out.</div><p style="margin:24px 0 0;font-size:16px;line-height:1.6;color:#ffffff;">Regards,<br><strong>{{company_name}}</strong><br>HR Team</p></td></tr></table></div>',
  updated_at = now()
where stage = 'interview_invite'
  and channel = 'email';

notify pgrst, 'reload schema';
