(() => {
  const fmtNumber = new Intl.NumberFormat('pt-BR',{maximumFractionDigits:2});
  const fmtCurrency = new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'});
  const f = (v,kind='n') => v == null || v === '' ? 'N/D' : kind === 'txt' ? String(v) : kind === '$' ? fmtCurrency.format(v) : kind === '%' ? fmtNumber.format(v*100)+'%' : fmtNumber.format(v);
  const dia = date => date?.split('-').reverse().join('/') || 'N/D';
  const iso = d => d.toISOString().slice(0,10);
  const addDays = (s,n) => { const d=new Date(s+'T00:00Z'); d.setUTCDate(d.getUTCDate()+n); return iso(d); };
  const gap = (a,b) => (Date.parse(b)-Date.parse(a))/86400000;
  const div = (a,b) => a == null || !b ? null : a/b;
  const diff = (a,b) => a == null || b == null ? null : Math.round((a-b)*100)/100;
  const sum = (rows,key) => {
    const vals=rows.map(r=>r[key]).filter(Number.isFinite);
    return vals.length ? Math.round(vals.reduce((a,b)=>a+b,0)*100)/100 : null;
  };
  const unique = rows => [...new Set(rows.filter(Boolean))].sort((a,b)=>a.localeCompare(b,'pt-BR'));
  const defaultStages = [
    ['oportunidades','Oportunidades recebidas'],['agendadas','Reuniões agendadas'],['reunioes','Reuniões realizadas'],
    ['qualificadas','Oportunidades qualificadas'],['pitches','Pitches realizados'],['enviadas','Propostas enviadas'],['vendas','Vendas fechadas']
  ];
  const fields = ['oportunidades','agendadas','reunioes','qualificadas','pitches','apresentadas','enviadas','novos_clientes',
    'no_shows','sem_status','reagendamentos','cancelamentos','transferencias','perdas','followups','pendentes','tarefas','tarefas_concluidas','contatos','novos_contatos','reunioes_dia','r2','abertas','em_negociacao','paradas','atrasadas'];
  const byRange = (r,low,high) => r.data ? r.data>=low && r.data<=high : r.inicio && r.fim && r.inicio>=low && r.fim<=high;
  const group = (rows,key) => Object.entries(Object.groupBy(rows,r=>r[key]||'A confirmar'));
  const settings = rows => rows.find(r=>r.tipo==='config')||{};
  const matches = (r,p) => (!p.closer || r.closer===p.closer) && (!p.funil || r.funil===p.funil);
  const validDates = p => p.inicio && p.fim && p.inicio<=p.fim;

  function covered(aggs,key) {
    // A daily row inside an aggregate period is already represented by the aggregate.
    return aggs.filter(r=>Number.isFinite(r[key])).sort((a,b)=>gap(b.inicio||b.data,b.fim||b.data)-gap(a.inicio||a.data,a.fim||a.data))
      .reduce((list,r)=>{
        const start=r.inicio||r.data,end=r.fim||r.data;
        if (!list.some(x=>x.closer===r.closer && (x.funil===r.funil || x.funil==='Todos os funis' || r.funil==='Todos os funis') && (x.inicio||x.data)<=end && (x.fim||x.data)>=start)) list.push(r);
        return list;
      },[]);
  }

  function metrics(rows,p) {
    const subset=rows.filter(r=>matches(r,p));
    const ranged=subset.filter(r=>byRange(r,p.inicio,p.fim));
    const reports=ranged.filter(r=>r.tipo==='periodo' && (!p.closer || r.closer));
    const sales=ranged.filter(r=>r.tipo==='venda');
    const cash=ranged.filter(r=>r.tipo==='caixa');
    const opps=subset.filter(r=>r.tipo==='oportunidade'&&r.data<=p.fim&&(!r.encerramento||r.encerramento>p.fim));
    const lost=subset.filter(r=>r.tipo==='oportunidade'&&r.status==='perdida'&&r.encerramento>=p.inicio&&r.encerramento<=p.fim);
    const records=ranged.filter(r=>r.tipo==='atividade');
    const financialKey = key => covered(reports.filter(r=>!p.closer && !r.closer || p.closer && r.closer),key);
    const stats={};
    for(const key of fields) {
      const eligible=['r2','abertas','em_negociacao','paradas','atrasadas'].includes(key)?reports.filter(r=>(r.fim||r.data)===p.fim):reports;
      const consolidated=covered(eligible.filter(r=>!r.closer),key);
      const individual=covered(eligible.filter(r=>r.closer&&!consolidated.some(c=>(r.inicio||r.data)<=(c.fim||c.data)&&(r.fim||r.data)>=(c.inicio||c.data))),key);
      stats[key]=sum(consolidated.concat(individual),key);
    }
    for(const key of ['contrato','caixa','vendas']) {
      const aggregates=financialKey(key);
      const detail=sales.filter(r=>!aggregates.some(a=>a.closer&&a.closer!==r.closer?false:byRange(r,a.inicio||a.data,a.fim||a.data)));
      const amounts=aggregates.map(r=>r[key]);
      if(key==='vendas' && detail.length) amounts.push(detail.length);
      if(key!=='vendas' && sum(detail,key)!=null) amounts.push(sum(detail,key));
      stats[key]=sum(amounts.map(value=>({value})),'value');
    }
    const goals=ranged.filter(r=>r.tipo==='meta');
    stats.meta=sum(goals.filter(r=>!r.closer),'valor') ?? sum(goals.filter(r=>r.closer),'valor');
    stats.conversao=div(stats.vendas,stats.reunioes);
    stats.taxa_proposta=div(stats.vendas,stats.enviadas);
    stats.taxa_apresentada=div(stats.vendas,stats.apresentadas);
    stats.taxa_apresentacao=div(stats.apresentadas,stats.reunioes);
    stats.taxa_comparecimento=div(stats.reunioes,stats.agendadas);
    const resolved=stats.reunioes==null||stats.no_shows==null?null:stats.reunioes+stats.no_shows;
    stats.taxa_desfecho=div(stats.reunioes,resolved);
    stats.taxa_no_show=div(stats.no_shows,resolved);
    stats.taxa_agendamento=div(stats.agendadas,stats.oportunidades);
    stats.taxa_agendamento_venda=div(stats.vendas,stats.agendadas);
    stats.taxa_global=div(stats.vendas,stats.oportunidades);
    stats.taxa_qualificada=div(stats.vendas,stats.qualificadas);
    stats.taxa_pitch=div(stats.pitches,stats.reunioes);
    stats.receita_oportunidade=div(stats.contrato,stats.oportunidades);
    stats.sem_pitch=diff(stats.reunioes,stats.pitches);
    stats.ticket=div(stats.contrato,stats.vendas);
    stats.caixa_recebido=sum(cash,'caixa');
    stats.ticket_caixa=div(stats.caixa,stats.vendas);
    stats.saldo=diff(stats.contrato,stats.caixa);
    stats.pct_caixa=div(stats.caixa,stats.contrato);
    stats.atingimento=div(stats.contrato,stats.meta);
    const durations=sales.filter(r=>r.abertura&&r.abertura<=r.data).map(r=>gap(r.abertura,r.data));
    stats.dias_fechamento=durations.length?durations.reduce((a,b)=>a+b,0)/durations.length:reports.find(r=>!r.closer&&Number.isFinite(r.dias_fechamento))?.dias_fechamento??null;
    const hasPipeline=subset.some(r=>r.tipo==='oportunidade'&&r.data<=p.fim);
    if(stats.r2==null&&hasPipeline)stats.r2=opps.filter(r=>String(r.etapa).toLocaleLowerCase('pt-BR')==='segunda reunião').length;
    stats.abertas=hasPipeline?opps.length:stats.abertas;
    stats.em_negociacao=hasPipeline?(sum(opps,'valor')??0):stats.em_negociacao;
    stats.valor_propostas=hasPipeline?(sum(opps.filter(r=>r.proposta_em&&r.proposta_em<=p.fim),'valor')??0):null;
    stats.aguardando=hasPipeline?(sum(opps.filter(r=>r.etapa==='Aguardando contrato'&&(!r.etapa_em||r.etapa_em<=p.fim)),'valor')??0):null;
    stats.distancia=stats.meta==null||stats.contrato==null?null:Math.max(0,diff(stats.meta,stats.contrato));
    const expected=opps.filter(r=>r.previsao>=p.inicio&&r.previsao<=p.fim);
    const scenario = factor => hasPipeline && expected.every(r=>Number.isFinite(r.valor)&&Number.isFinite(r.probabilidade)) ?
      expected.reduce((total,r)=>total+r.valor*Math.min(1,(r.probabilidade/100)*factor),0):null;
    stats.conservador=scenario(.75);
    stats.provavel=scenario(1);
    stats.otimista=scenario(1.25);
    stats.projecao=stats.provavel==null||stats.contrato==null?null:stats.contrato+stats.provavel;
    stats.perdas=stats.perdas??(hasPipeline?lost.length:null);
    stats.valor_perdido=hasPipeline?(sum(lost,'valor')??0):null;
    stats.taxa_perda=stats.perdas==null||stats.vendas==null?null:div(stats.perdas,stats.perdas+stats.vendas);
    for(const [key,tipo] of [['followups','followup'],['pendentes','followup_pendente'],['tarefas_concluidas','tarefa_concluida']]) {
      const found=records.filter(r=>r.atividade===tipo);
      if(found.length) stats[key]=found.length;
    }
    const cutoff=settings(rows).dias_parado||7;
    const stale=opps.filter(r=>gap(r.atualizacao&&r.atualizacao<=p.fim?r.atualizacao:r.data,p.fim)>=cutoff);
    const overdue=opps.filter(r=>r.proximo_followup&&r.proximo_followup<=p.fim);
    const noFollow=opps.filter(r=>!r.proximo_followup || r.proximo_followup<=p.fim);
    const unanswered=stale.filter(r=>r.proposta_em && r.proposta_em<=p.fim);
    const expiring=opps.filter(r=>r.vencimento>=p.fim && r.vencimento<=addDays(p.fim,3));
    const next=opps.filter(r=>r.proxima_reuniao>p.fim).sort((a,b)=>a.proxima_reuniao.localeCompare(b.proxima_reuniao));
    return {stats,ranged,sales,cash,opps,lost,stale,overdue,noFollow,unanswered,expiring,next,hasPipeline,reports};
  }

  function select(rows,params) {
    const dates=rows.flatMap(r=>[r.data,r.inicio,r.fim].filter(Boolean)).sort();
    const latest=dates.at(-1)||new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo'}).format();
    const p={...params,inicio:params.inicio||latest.slice(0,7)+'-01',fim:params.fim||latest};
    const modeTypes=new Set(['periodo','venda','caixa']);
    const modes=validDates(p)?unique(rows.filter(r=>modeTypes.has(r.tipo)&&r.funil!=='Todos os funis'&&byRange(r,p.inicio,p.fim)).map(r=>r.funil)):[];
    // Um funil histórico não deve apresentar zero num período sem dados desse funil.
    if(p.funil&&!modes.includes(p.funil))p.funil='';
    const names=unique(rows.filter(r=>r.tipo!=='config').map(r=>r.closer));
    const periods=unique(rows.filter(r=>r.tipo==='periodo'&&r.inicio&&r.fim).map(r=>r.inicio+'_'+r.fim)).reverse();
    if(!validDates(p)) return {p,invalid:true,names,modes,periods,latest};
    const current=metrics(rows,p);
    const compareEnd=addDays(p.inicio,-1), compareStart=addDays(compareEnd,-gap(p.inicio,p.fim));
    const previous=metrics(rows,{...p,inicio:compareStart,fim:compareEnd}).stats;
    const monday=addDays(p.fim,-(new Date(p.fim+'T00:00Z').getUTCDay()+6)%7);
    const week=metrics(rows,{...p,inicio:monday}).stats;
    const month=metrics(rows,{...p,inicio:p.fim.slice(0,7)+'-01'}).stats;
    const performers=names.filter(name=>!p.closer||name===p.closer).map(name=>({nome:name,...metrics(rows,{...p,closer:name}).stats}))
      .filter(r=>['meta','vendas','reunioes','abertas','contrato','caixa'].some(k=>r[k]!=null));
    return {p,names,modes,periods,latest,current,previous,week,month,performers,settings:settings(rows)};
  }

  window.mk6 = {f,dia,iso,addDays,gap,div,diff,sum,group,unique,defaultStages,select,metrics};
  dash.calc('painel_closers',{inputs:['registros'],fn:rows=>select(rows,dash.params())});
})();
