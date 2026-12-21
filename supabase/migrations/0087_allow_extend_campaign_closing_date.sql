-- Allow extending an open campaign's closing_date from the frontend even after
-- applications exist, while keeping other job details locked and closed campaigns
-- read-only.

create or replace function public.guard_campaign_details()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if old.status = 'closed'
     and row(
       old.name, old.jd_text, old.number_of_rounds, old.location,
       old.work_arrangement, old.opening_date, old.closing_date,
       old.number_of_openings, old.salary_min, old.salary_max,
       old.salary_currency, old.salary_period
     ) is distinct from row(
       new.name, new.jd_text, new.number_of_rounds, new.location,
       new.work_arrangement, new.opening_date, new.closing_date,
       new.number_of_openings, new.salary_min, new.salary_max,
       new.salary_currency, new.salary_period
     ) then
    raise exception 'closed_job_read_only' using detail = 'Reopen the job before changing its details.';
  end if;

  if old.jd_text is distinct from new.jd_text
     and exists (select 1 from public.campaign_rounds r where r.campaign_id = old.id) then
    raise exception 'job_description_locked' using detail = 'The job description cannot change after rounds are created.';
  end if;

  if exists (select 1 from public.applications a where a.campaign_id = old.id) then
    if row(
      old.name, old.number_of_rounds, old.location, old.work_arrangement,
      old.opening_date, old.number_of_openings,
      old.salary_min, old.salary_max, old.salary_currency, old.salary_period
    ) is distinct from row(
      new.name, new.number_of_rounds, new.location, new.work_arrangement,
      new.opening_date, new.number_of_openings,
      new.salary_min, new.salary_max, new.salary_currency, new.salary_period
    ) then
      raise exception 'job_details_locked' using detail = 'Job details cannot change after applications exist. Close this job and create another.';
    end if;

    if new.closing_date is distinct from old.closing_date
       and old.closing_date is not null
       and new.closing_date < old.closing_date then
      raise exception 'closing_date_cannot_shrink' using detail = 'Closing date can only be extended after applications exist.';
    end if;
  end if;

  return new;
end;
$$;
