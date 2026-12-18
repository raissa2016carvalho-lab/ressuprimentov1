-- Cria os logins dos almoxarifes direto no Supabase (rodar no SQL Editor do Supabase).
-- * cada um ganha uma senha provisória aleatória (aparece no resultado: copie e entregue a cada um);
-- * a conta já nasce confirmada; no 1º acesso pelo Painel principal o sistema obriga a trocar a senha;
-- * quem já tem conta é pulado (não muda a senha de ninguém);
-- * os acessos aos sistemas já foram liberados, isto só cria o login.
-- O resultado é a única vez em que as senhas aparecem: exporte/copie antes de fechar.

with l(email) as (values
  ('allef.rodrigues@beq.com.br'),('antonio.felipe@beq.com.br'),('augusto.gamma@beq.com.br'),
  ('daniel.carvalho@beq.com.br'),('daniel.conceicao@beq.com.br'),('diogenes.anjos@beq.com.br'),
  ('erico.menezes@beq.com.br'),('gustavo.araujo@beq.com.br'),('hermeson.dias@beq.com.br'),
  ('igor.oliveira@beq.com.br'),('jardeson.silva@beq.com.br'),('jucileudo.amorim@beq.com.br'),
  ('leandro.santos@beq.com.br'),('lucas.silveira@beq.com.br'),('luciano.silveira@beq.com.br'),
  ('matheus.gabriel@beq.com.br'),('maxwel.silva@beq.com.br'),('petson.macedo@beq.com.br'),
  ('rafael.sousa@beq.com.br')
),
n as (
  select lower(trim(l.email)) as email, gen_random_uuid() as id,
         'Bq' || substr(md5(random()::text || clock_timestamp()::text), 1, 6) as senha
  from l
  where not exists (select 1 from auth.users u where lower(u.email) = lower(trim(l.email)))
),
u as (
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
                          raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
                          confirmation_token, recovery_token, email_change_token_new, email_change)
  select '00000000-0000-0000-0000-000000000000', n.id, 'authenticated', 'authenticated', n.email,
         extensions.crypt(n.senha, extensions.gen_salt('bf')), now(),
         '{"provider":"email","providers":["email"]}'::jsonb, '{"senha_trocada":false}'::jsonb, now(), now(),
         '', '', '', ''
  from n
  returning id
),
i as (
  insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  select gen_random_uuid(), n.id, n.id::text,
         jsonb_build_object('sub', n.id::text, 'email', n.email, 'email_verified', true),
         'email', now(), now(), now()
  from n join u on u.id = n.id
  returning user_id
)
select n.email as "E-mail", n.senha as "Senha provisória", 'https://ressuprimentov1.vercel.app/los.html' as "Link"
from n join i on i.user_id = n.id
order by 1;
