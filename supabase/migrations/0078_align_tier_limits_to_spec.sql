-- Align tier_limits table with subscription model spec (Section 4.1)

update public.tier_limits
set
  max_rounds = 2,
  active_campaigns = 1,
  resumes_screened = 15,
  ai_interview = 1,
  ai_voice_screening = 0,
  scheduled_round = 2,
  offers_per_month = 0,
  retention_days = 7
where id = 'free';

update public.tier_limits
set
  max_rounds = 3,
  active_campaigns = 5,
  resumes_screened = 500,
  ai_interview = 10,
  ai_voice_screening = 100,
  scheduled_round = 100,
  offers_per_month = 5,
  retention_days = 90
where id = 'basic';

update public.tier_limits
set
  max_rounds = 6,
  active_campaigns = 25,
  resumes_screened = null,
  ai_interview = 100,
  ai_voice_screening = 300,
  scheduled_round = 250,
  offers_per_month = null,
  retention_days = 365
where id = 'growth';
