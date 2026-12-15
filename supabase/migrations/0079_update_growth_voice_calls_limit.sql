-- Update Growth plan monthly AI voice calls cap from 300 to 200
update public.tier_limits
set ai_voice_screening = 200
where id = 'growth';
