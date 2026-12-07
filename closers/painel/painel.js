(() => {
  const {f,dia,addDays,gap,div,sum,group}=window.mk6;
  const $=id=>document.getElementById(id);
  const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const empty=msg=>'<p class="empty">'+esc(msg||'Sem dados para este recorte.')+'</p>';
  const card=(label,value,kind,note='')=>'<div class="tile"><small>'+esc(label)+'</small><strong>'+esc(f(value,kind))+'</strong>'+(note?'<div class="comparison">'+esc(note)+'</div>':'')+'</div>';
  const grid=(s,items,cls='derived')=>'<div class="'+cls+'">'+items.map(([label,key,kind,note])=>card(label,s[key],kind,note)).join('')+'</div>';
  const section=(id,n,title,sub,content)=>'<section id="'+id+'"><div class="section-title"><span>'+n+'</span><div><h2>'+title+'</h2><p>'+sub+'</p></div></div>'+content+'</section>';
  const table=(columns,rows,opts={})=>rows.length?'<div class="scroll"><table><thead><tr>'+columns.map(([name])=>'<th scope="col">'+esc(name)+'</th>').join('')+'</tr></thead><tbody>'+rows.map((row,i)=>'<tr>'+columns.map(([,key,type],j)=>{
    const value=row[key];
    if(j===0&&opts.select&&value!=='TOTAL') return '<td><button class="tableButton" data-select-closer="'+esc(value)+'">'+esc(value)+'</button></td>';
    let content=esc(f(value,type));
    if(opts.heat&&type==='%'&&value!=null) {
      const average=opts.average?.[key];
      const mark=average==null||value===average?'':value>average?' ↑':' ↓';
      content='<span class="heat" style="background:rgba(232,21,46,'+Math.max(.07,Math.min(.4,value*.5))+')" title="'+esc(average==null?'Taxa':('Taxa consolidada '+f(average,'%')))+'">'+content+mark+'</span>';
    }
    return '<td>'+content+'</td>';
  }).join('')+'</tr>').join('')+'</tbody></table></div>':empty(opts.empty);
  const miniTable=(title,cols,rows,opts)=>'<h3 class="minor">'+title+'</h3>'+table(cols,rows,opts);
  const options=(items,current,label)=>'<option value="">'+label+'</option>'+items.map(([k,v])=>'<option value="'+esc(k)+'" '+(k===current?'selected':'')+'>'+esc(v)+'</option>').join('');
  const buttonStrip=(field,entries,active)=>'<div class="tabs no-print">'+entries.map(([k,label])=>'<button data-field="'+field+'" data-key="'+esc(k)+'" aria-pressed="'+(k===active)+'">'+esc(label)+'</button>').join('')+'</div>';
  const dated=rows=>rows.map(r=>({...r,ganho:dia(r.data),proxima:dia(r.proxima_reuniao),vence:dia(r.vencimento)}));
  const change=(a,b)=>a!=null&&b>0?'vs. período anterior '+(a>=b?'+':'')+f(a/b-1,'%'):'';
  const salesCols=[['Data do ganho','ganho','txt'],['Closer','closer','txt'],['Vendas','vendas'],['Contrato','contrato','$'],['Caixa vinculado','caixa','$']];
  function dayFinancial(c, individual) {
    return c.reports.filter(r=>r.data&&Boolean(r.closer)===individual&&Number.isFinite(r.vendas));
  }
  function chart(rows,p) {
    const grouped=new Map();
    const kind=p.serie==='atividade'?'n':'$';
    const dayKey=d=>p.agrupamento==='mes'?d.slice(0,7)+'-01':p.agrupamento==='semana'?addDays(d,-(new Date(d+'T00:00Z').getUTCDay()+6)%7):d;
    if(gap(p.inicio,p.fim)<=730) for(let d=p.inicio;d<=p.fim;d=addDays(d,1)) grouped.set(dayKey(d),null);
    const applicable=rows.filter(r=>r.data);
    for(const r of applicable) {
      const key=dayKey(r.data);
      const value=p.serie==='atividade'?(r.tipo==='venda'?1:null):p.serie==='caixa'?r.caixa:r.contrato;
      if(value!=null) grouped.set(key,(grouped.get(key)||0)+value);
    }
    const dates=[...grouped.keys()].sort();
    if(!applicable.length||!dates.length) return empty('Sem lançamentos datados para montar a evolução.');
    const vals=dates.map(d=>grouped.get(d));
    const best=vals.indexOf(Math.max(...vals.filter(v=>v!=null)));
    const x=i=>68+i*675/Math.max(1,dates.length-1);
    const max=Math.max(1,...vals);
    const y=v=>159-(v??0)/max*125;
    const line=vals.map((v,i)=>x(i)+','+y(v)).join(' ');
    const ticks=[0,.25,.5,.75,1].map(t=>'<line x1="68" y1="'+y(max*t)+'" x2="743" y2="'+y(max*t)+'" stroke="#32282f"/><text x="64" y="'+(y(max*t)+4)+'" text-anchor="end">'+esc(new Intl.NumberFormat('pt-BR',{notation:'compact',maximumFractionDigits:1}).format(max*t))+'</text>').join('');
    const datesLabel=dates.map((d,i)=>i===dates.length-1||i%Math.max(1,Math.ceil(dates.length/7))===0?'<text x="'+x(i)+'" y="184" text-anchor="middle">'+esc(dia(d).slice(0,5))+'</text>':'').join('');
    return '<svg class="chart" viewBox="0 0 770 195" role="img" aria-label="Evolução de '+(kind==='$'?'valores em reais':'vendas')+'">'+ticks+'<polygon points="68,159 '+line+' '+x(vals.length-1)+',159" fill="#e8152e22"/><polyline points="'+line+'" fill="none" stroke="#f5435a" stroke-width="3"/>'+vals.map((v,i)=>v==null?'':'<circle cx="'+x(i)+'" cy="'+y(v)+'" r="3" fill="#ff7085"><title>'+dia(dates[i])+' · '+esc(f(v,kind))+'</title></circle>').join('')+datesLabel+'</svg>'+(best>=0?'<p class="coverage">Maior valor da série: '+dia(dates[best])+' · '+esc(f(vals[best],kind))+'</p>':'');
  }

  const profileIndicators=[
    [['Reuniões realizadas','reunioes'],['Propostas apresentadas','apresentadas']],
    [['Vendas','vendas'],['Total de contratos','contrato','$']],
    [['Caixa coletado','caixa','$'],['% recebido em caixa','pct_caixa','%']],
    [['Ticket médio de contrato','ticket','$'],['Ticket médio de caixa','ticket_caixa','$']],
    [['Vendas ÷ reuniões','conversao','%'],['Vendas ÷ propostas','taxa_apresentada','%']],
    [['Propostas ÷ reuniões','taxa_apresentacao','%'],['Saldo a receber','saldo','$']]
  ];
  const profileId=name=>'ficha-'+encodeURIComponent(name);
  const moneyColumns=[['Vendas','vendas'],['Contrato','contrato','$'],['Caixa coletado','caixa','$']];
  const productColumns=[['Produto','nome','txt'],...moneyColumns,['Ticket médio de contrato','ticket','$']];

  function dimensions(rows,tipo) {
    return group(rows.filter(r=>r.tipo===tipo),'nome').map(([nome,items])=>{
      const vendas=sum(items,'vendas'),contrato=sum(items,'contrato');
      return {nome,vendas,contrato,caixa:sum(items,'caixa'),ticket:div(contrato,vendas)};
    }).sort((a,b)=>(b.contrato??0)-(a.contrato??0));
  }

  function profile(closer,p,current) {
    const name=closer.nome;
    const metrics=profileIndicators.map(pair=>Object.fromEntries(pair.flatMap(([label,key,kind],index)=>[
      ['label'+index,label],['value'+index,f(closer[key],kind)]
    ])));
    const profileSales=dated(dayFinancial(current,true).filter(r=>r.closer===name&&r.vendas>0)).sort((a,b)=>b.data.localeCompare(a.data));
    const products=dimensions(current.ranged.filter(r=>r.closer===name),'produto');
    const metricColumns=[['Indicador','label0','txt'],['Resultado','value0','txt'],['Indicador','label1','txt'],['Resultado','value1','txt']];
    const ownSalesCols=salesCols.filter(([,key])=>key!=='closer');
    const r2='<p class="coverage">R2 no funil Vendas em '+esc(dia(p.fim))+' · <strong>'+esc(f(closer.r2))+'</strong></p>';
    return '<article class="ficha" id="'+esc(profileId(name))+'" tabindex="-1"><h3>'+esc(name)+'</h3><p class="coverage">Performance individual e vendas conferidas · '+esc(dia(p.inicio)+' a '+dia(p.fim))+'</p>'+
      '<div class="ficha-indicadores">'+table(metricColumns,metrics)+'</div>'+
      miniTable('Vendas conferidas',ownSalesCols,profileSales,{empty:closer.vendas===0?'Nenhuma venda fechada no período.':'Sem vendas detalhadas para este recorte.'})+
      miniTable('Produtos vendidos',productColumns,products,{empty:closer.vendas===0?'Nenhum produto vendido no período.':'Sem produtos detalhados para este recorte.'})+r2+'</article>';
  }

  function render(el) {
    const v=dash.data('painel_closers').data;
    if(!v) return;
    const {p,current:c}=v;
    $('historico').innerHTML=options(v.periods.map(key=>[key,key.split('_').map(dia).join(' a ')]),p.inicio+'_'+p.fim,'Intervalo personalizado');
    $('closer').innerHTML=options(v.names.map(name=>[name,name]),p.closer,'Todos os closers');
    $('funil-filtro').innerHTML=options(v.modes.map(name=>[name,name]),p.funil,'Todos os funis');
    $('inicio').value=p.inicio;
    $('fim').value=p.fim;
    if(v.invalid) {el.innerHTML=empty('Escolha uma data final igual ou posterior à inicial.'); return;}
    const s=c.stats;
    const headline=(label,a)=>a.vendas==null?label+' · Sem vendas apuradas para este recorte.':
      label+' · '+f(a.contrato,'$')+' vendidos, '+f(a.caixa,'$')+' em caixa vinculado, '+f(a.vendas)+(a.vendas===1?' venda e ':' vendas e ')+f(a.conversao,'%')+' de conversão por reunião.';
    const summary='<div class="summary"><div><b>'+dia(p.inicio)+' a '+dia(p.fim)+'</b> · '+esc(headline('Período',s))+'</div><div>'+esc(headline('Semana até '+dia(p.fim),v.week))+'</div><div>'+esc(headline('Mês até '+dia(p.fim),v.month))+'</div></div>';
    const financial=[
      ['Valor dos contratos','contrato','$',change(s.contrato,v.previous.contrato)],
      ['Caixa coletado','caixa','$',change(s.caixa,v.previous.caixa)],['Saldo a receber','saldo','$'],
      ['Ticket médio de contrato','ticket','$'],['Ticket médio de caixa','ticket_caixa','$'],['% recebido em caixa','pct_caixa','%']
    ];
    const funnel=[['Leads no funil Vendas','oportunidades'],['Agendamentos','agendadas'],['Reuniões realizadas','reunioes'],['Propostas apresentadas','apresentadas'],['Vendas fechadas','vendas'],['Novos clientes','novos_clientes']];
    const rates=[
      ['Vendas ÷ reuniões','conversao','%'],['Vendas ÷ propostas','taxa_apresentada','%'],
      ['Propostas ÷ reuniões','taxa_apresentacao','%'],['Vendas ÷ leads do funil','taxa_global','%'],['Agendamentos ÷ leads do funil','taxa_agendamento','%'],['Vendas ÷ agendamentos','taxa_agendamento_venda','%'],
      ['Reuniões ÷ agendamentos','taxa_comparecimento','%'],['Tempo médio de fechamento (dias)','dias_fechamento'],
      ['Vendas perdidas','perdas']
    ];
    const attendance=[['Comparecimento com desfecho','taxa_desfecho','%'],['Taxa de no-show com desfecho','taxa_no_show','%'],['No-shows','no_shows'],['Sem desfecho após o término previsto','sem_status']];
    const operations=[['Reagendamentos','reagendamentos'],['Cancelamentos','cancelamentos'],['Transferências','transferencias']];
    const ccols=[['Closer','nome','txt'],['Reuniões','reunioes'],['R2 no corte','r2'],['Propostas','apresentadas'],['Vendas','vendas'],['Contrato','contrato','$'],['Caixa coletado','caixa','$'],['Vendas ÷ reuniões','conversao','%']];
    const sellers=p.closer?v.performers:[...v.performers,{...s,nome:'TOTAL'}];
    const granular=dated(dayFinancial(c,true).filter(r=>r.vendas>0)).sort((a,b)=>b.data.localeCompare(a.data));
    const chartRows=dayFinancial(c,Boolean(p.closer));
    const breakdown=c.ranged.filter(r=>r.tipo==='motivo');
    const ops=grid(s,operations)+(breakdown.length?miniTable('Motivos de perda',[['Motivo','nome','txt'],['Perdas','quantidade']],breakdown):'');
    const profiles=v.performers.map(closer=>profile(closer,p,c)).join('')||empty('Sem dados individuais para este recorte.');
    const comparison='As taxas com desfecho excluem reuniões sem status. A contagem de pendências inclui somente reuniões com horário de término conferido e já passado; não inclui reuniões futuras, em curso ou sem confirmação de horário.';
    const stock=c.ranged.filter(r=>r.tipo==='estoque'&&r.nome==='Segunda reunião'&&r.data===p.fim);
    const r2Explanation='R2 é o estoque da coluna Segunda reunião do funil Vendas na data de corte.'+
      (p.closer&&s.r2==null?' O CRM não informou esse estoque para o closer.':
        !p.closer&&stock.length?' Estoque observado na data de consulta: '+f(stock[0].quantidade)+'.':'');
    el.innerHTML=summary+
      section('funil','01','Visão geral de vendas','Funil comercial, contratos e recebimentos.',grid(s,funnel,'kpis')+grid(s,financial)+
        '<h3 class="minor">Taxas do funil</h3>'+grid(s,rates)+
        '<h3 class="minor">Comparecimento e no-show</h3><p class="coverage">'+comparison+'</p>'+grid(s,attendance)+
        '<h3 class="minor">Operação comercial</h3>'+ops)+
      section('closers','02','Vendas e caixa por closer','Reuniões, R2, propostas, vendas e conversão.',table(ccols,sellers,{select:true,heat:true,average:s})+
        '<p class="coverage">'+esc(r2Explanation)+'</p>'+
        (p.closer?'<button class="no-print" data-select-closer="">Voltar ao consolidado</button>':''))+
      section('vendas','03','Vendas fechadas','Totais por dia de ganho e por closer, sem dados de clientes.',table(salesCols,granular))+
      section('produtos','04','Produtos vendidos','Volume, contrato e caixa por produto.',table(productColumns,dimensions(c.ranged,'produto')))+
      section('canais','05','Vendas por canal de origem','Atribuição das vendas ganhas por canal.',table([['Canal','nome','txt'],...moneyColumns],dimensions(c.ranged,'canal')))+
      section('evolucao','06','Contrato por dia','Valor contratado pela data do ganho.',buttonStrip('agrupamento',[['dia','Dia'],['semana','Semana'],['mes','Mês']],p.agrupamento)+chart(chartRows,{...p,serie:'contrato'}))+
      section('fichas','07','Performance individual por vendedor','Indicadores, vendas conferidas, produtos e R2 de cada closer.',profiles)+
      section('criterios','08','Como ler os números','Critérios do relatório de vendas.', '<p>Agendamentos contam pelo dia da marcação. Reuniões realizadas e propostas apresentadas contam pelo dia da reunião. Vendas contam pela data do ganho. O caixa coletado está vinculado às vendas ganhas no período.</p><p>N/D indica falta de dados para calcular a métrica no recorte.</p>');
  }

  dash.draw('dashboard',render);
  $('imprimir').onclick=()=>window.print();
  $('inicio').onchange=e=>dash.setParams({inicio:e.target.value});
  $('fim').onchange=e=>dash.setParams({fim:e.target.value});
  $('closer').onchange=e=>dash.setParams({closer:e.target.value});
  $('funil-filtro').onchange=e=>dash.setParams({funil:e.target.value});
  $('historico').onchange=e=>{if(e.target.value){const [inicio,fim]=e.target.value.split('_');dash.setParams({inicio,fim});}};
  $('semana').onclick=()=>{
    const fim=$('fim').value;
    if(fim) dash.setParams({inicio:addDays(fim,-(new Date(fim+'T00:00Z').getUTCDay()+6)%7),fim});
  };
  $('mes').onclick=()=>{const fim=$('fim').value;if(fim)dash.setParams({inicio:fim.slice(0,7)+'-01',fim});};
  $('limpar').onclick=()=>dash.resetParams();
  $('dashboard').addEventListener('click',e=>{
    const b=e.target.closest('button');
    if(!b) return;
    if(b.dataset.field){dash.setParams({[b.dataset.field]:b.dataset.key});document.querySelector('[data-field="'+b.dataset.field+'"][data-key="'+b.dataset.key+'"]')?.focus();}
    if(b.dataset.selectCloser!==undefined){
      const name=b.dataset.selectCloser;
      if(name&&$(profileId(name))){
        $(profileId(name)).focus();
        $(profileId(name)).scrollIntoView({block:'start'});
      }else{
        dash.setParams({closer:''});
        $('closer').focus();
      }
    }
  });
})();
