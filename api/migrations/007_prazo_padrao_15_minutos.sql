-- 007: aplica o novo prazo padrão aos pontos que ainda usam o padrão antigo.
update public.pontos_monitoramento
  set minutos_para_desatualizar = 15
  where minutos_para_desatualizar = 720;

alter table public.pontos_monitoramento
  alter column minutos_para_desatualizar set default 15;
