/*
 * Motor do Painel de Métricas MK6 fora do Claude, para o GitHub Pages.
 *
 * Dentro do Claude, o painel roda sobre o motor do Claude, que lê os dados,
 * executa os cálculos (dash.calc), desenha as partes (dash.draw) e cuida dos
 * filtros (dash.params). Este arquivo faz o mesmo papel num site comum:
 *  - lê os arquivos do painel em /painel (sem alterá-los);
 *  - lê os números em /dados (periodos.json, linhas.json, params.json);
 *  - oferece ao painel as mesmas funções que ele usa no Claude.
 *
 * Os números ficam nos próprios arquivos dados/*.json do repositório.
 * Leitura: pela API do GitHub (sempre a versão mais nova); se falhar, pelos arquivos do site.
 * Gravação: o "Salvar" da seção 08 vira um commit nesses arquivos, pela API do GitHub,
 * com um token pedido uma vez por aparelho. Nada de HTML precisa ser publicado de novo.
 * O repositório é descoberto pelo endereço do GitHub Pages (dono.github.io/repositorio);
 * para outro endereço, preencha config.json.
 */
(function () {
  'use strict';

  var PASTA_PAINEL = 'painel/';
  var VERSAO_APP = document.currentScript ? new URL(document.currentScript.src).searchParams.get('v') : null;
  var FONTES = { registros: 'dados/registros.json' };
  var OPCIONAIS = {};
  var ARQUIVO_PARAMS = 'dados/params.json';
  var ARQUIVO_CONFIG = 'config.json';
  var COLECAO_FONTE = {'data/closers/registros': 'registros'};
  var CHAVE_TOKEN = 'mk6-closers-token-github';
  var siteApi = false;
  var gravavel = false;
  var repo = null; // {owner, repo, branch}

  var fontes = {};
  var calcs = [];
  var calcPorId = {};
  var resultados = {};
  var desenhos = {};
  var estados = new WeakMap();
  var desenhados = new WeakSet();
  var larguras = new WeakMap();
  var ouvintes = [];
  var padroes = {};
  var parametros = {};
  var iniciado = false;
  var assinaturas = {};
  // Cada desenho é refeito quando muda algum dado que ele leu (como no Claude).
  var PARAMS_ID = '\u0000params';
  var dependencias = new WeakMap();
  var leituras = null;

  function copia(obj) { return JSON.parse(JSON.stringify(obj || {})); }

  function estadoDe(id) {
    if (Object.prototype.hasOwnProperty.call(fontes, id)) return fontes[id];
    if (Object.prototype.hasOwnProperty.call(calcPorId, id)) return resultados[id] || {status: 'loading', data: null};
    return {status: 'missing', data: []};
  }

  function calcular() {
    resultados = {};
    var emCurso = {};
    function avaliar(id) {
      if (Object.prototype.hasOwnProperty.call(fontes, id)) return fontes[id];
      var c = calcPorId[id];
      if (!c) return {status: 'missing', data: [], message: 'Fonte inexistente: ' + id};
      if (resultados[id]) return resultados[id];
      if (emCurso[id]) return {status: 'error', data: null, message: 'Cálculo circular: ' + id};
      emCurso[id] = true;
      var entradas = (c.inputs || []).map(avaliar);
      var ruim = null;
      for (var i = 0; i < entradas.length; i++) { if (entradas[i].status !== 'ok') { ruim = entradas[i]; break; } }
      var r;
      if (ruim) {
        r = {status: ruim.status === 'loading' ? 'loading' : 'error', data: null, message: ruim.message || ''};
      } else {
        try {
          r = {status: 'ok', data: c.fn.apply(null, entradas.map(function (e) { return e.data; }))};
        } catch (erro) {
          console.error('[painel] erro no cálculo "' + id + '":', erro);
          r = {status: 'error', data: null, message: String((erro && erro.message) || erro)};
        }
      }
      emCurso[id] = false;
      resultados[id] = r;
      return r;
    }
    calcs.forEach(function (c) { avaliar(c.id); });
  }

  function idsConhecidos() {
    return Object.keys(fontes).concat(calcs.map(function (c) { return c.id; }));
  }

  function desenhar(el) {
    var nome = el.getAttribute('data-draw');
    var impl = desenhos[nome];
    if (!impl) return;
    var anteriores = leituras;
    leituras = new Set((el.getAttribute('data-source') || '').split(/\s+/).filter(Boolean));
    try {
      if (typeof impl === 'function') {
        impl(el);
      } else {
        if (!estados.has(el)) estados.set(el, typeof impl.mount === 'function' ? impl.mount(el) : {});
        if (typeof impl.update === 'function') impl.update(el, estados.get(el));
      }
    } catch (erro) {
      console.error('[painel] erro ao desenhar "' + nome + '":', erro);
    }
    dependencias.set(el, leituras);
    leituras = anteriores;
    desenhados.add(el);
    larguras.set(el, el.clientWidth);
  }

  function avisarOuvintes() {
    ouvintes.slice().forEach(function (fn) {
      try { fn(); } catch (erro) { console.error('[painel] erro em onData:', erro); }
    });
  }

  function atualizar(tudo) {
    calcular();
    var mudou = {};
    idsConhecidos().forEach(function (id) {
      var d = estadoDe(id);
      var s = d.status + '|' + JSON.stringify(d.data);
      if (s !== assinaturas[id]) { mudou[id] = true; assinaturas[id] = s; }
    });
    var sp = JSON.stringify(parametros);
    if (sp !== assinaturas[PARAMS_ID]) { mudou[PARAMS_ID] = true; assinaturas[PARAMS_ID] = sp; }
    document.querySelectorAll('[data-draw]').forEach(function (el) {
      if (!desenhos[el.getAttribute('data-draw')]) return;
      var deps = dependencias.get(el);
      var afetado = !deps || Array.from(deps).some(function (id) { return mudou[id]; });
      if (tudo || !desenhados.has(el) || afetado) desenhar(el);
    });
    avisarOuvintes();
  }

  var dash = {
    calc: function (id, def) {
      var c = {id: id, inputs: (def && def.inputs) || [], fn: def && def.fn, title: def && def.title, description: def && def.description};
      if (calcPorId[id]) calcs = calcs.filter(function (x) { return x.id !== id; });
      calcs.push(c);
      calcPorId[id] = c;
      if (iniciado) atualizar(false);
    },
    data: function (id) {
      if (leituras) leituras.add(id);
      var d = estadoDe(id);
      return {
        status: d.status,
        data: d.data,
        message: d.message || '',
        refreshing: false,
        truncated: false,
        meta: null,
        columns: Array.isArray(d.data) && d.data.length && typeof d.data[0] === 'object' && d.data[0] !== null ? Object.keys(d.data[0]) : [],
      };
    },
    draw: function (nome, impl) {
      if (impl !== undefined) {
        desenhos[nome] = impl;
        if (!iniciado) return;
      }
      document.querySelectorAll('[data-draw]').forEach(function (el) {
        if (el.getAttribute('data-draw') === nome) desenhar(el);
      });
    },
    params: function () {
      if (leituras) leituras.add(PARAMS_ID);
      return copia(parametros);
    },
    setParams: function (novos) {
      Object.keys(novos || {}).forEach(function (k) { parametros[k] = novos[k]; });
      if (iniciado) atualizar(false);
    },
    resetParams: function () {
      parametros = copia(padroes);
      if (iniciado) atualizar(false);
    },
    onData: function (fn) {
      if (typeof fn !== 'function') return;
      ouvintes.push(fn);
      try { fn(); } catch (erro) { console.error('[painel] erro em onData:', erro); }
    },
  };
  window.dash = dash;

  // O painel grava pelo banco do Claude (db.doc(caminho).set/delete). Aqui cada
  // gravação muda o dado na página na hora (o painel recalcula, como no Claude)
  // e entra numa fila. Quando o "Salvar" termina, a fila inteira vira um único
  // commit nos arquivos dados/*.json do repositório, pela API do GitHub.
  // Um aviso no canto da tela mostra se o commit deu certo.
  function porId(a, b) { return a.id < b.id ? -1 : a.id > b.id ? 1 : 0; }

  function lerToken() {
    try { return localStorage.getItem(CHAVE_TOKEN) || ''; } catch (e) { return ''; }
  }
  function guardarToken(s) {
    try { if (s) localStorage.setItem(CHAVE_TOKEN, s); else localStorage.removeItem(CHAVE_TOKEN); } catch (e) { /* navegador sem armazenamento */ }
  }
  function pedirToken() {
    var t = lerToken();
    if (t) return t;
    t = (window.prompt('Para salvar, cole o token do GitHub com permissão de escrita neste repositório (veja o LEIA-ME). Ele fica guardado só neste navegador.') || '').trim();
    if (t) guardarToken(t);
    return t;
  }

  function aplicarEm(lista, op) {
    var resto = (lista || []).filter(function (d) { return d && d.id !== op.id; });
    var nova = op.acao === 'delete' ? resto : resto.concat([Object.assign({}, op.dados, {id: op.id})]);
    nova.sort(porId);
    return nova;
  }

  function aplicarLocal(op) {
    var atual = (fontes[op.fonte] && Array.isArray(fontes[op.fonte].data)) ? fontes[op.fonte].data : [];
    fontes[op.fonte] = {status: 'ok', data: aplicarEm(atual, op)};
    if (iniciado) atualizar(false);
  }

  // ---- API do GitHub ----
  function github(caminho, opcoes, token) {
    opcoes = opcoes || {};
    var cab = {'Accept': 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28'};
    if (token) cab.Authorization = 'Bearer ' + token;
    if (opcoes.corpo) cab['Content-Type'] = 'application/json';
    return fetch('https://api.github.com/repos/' + encodeURIComponent(repo.owner) + '/' + encodeURIComponent(repo.repo) + caminho, {
      method: opcoes.metodo || 'GET',
      headers: cab,
      body: opcoes.corpo ? JSON.stringify(opcoes.corpo) : undefined,
      cache: 'no-store',
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (c) {
        if (!r.ok) {
          var e = new Error(c.message || ('GitHub respondeu ' + r.status));
          e.status = r.status;
          throw e;
        }
        return c;
      });
    });
  }

  function textoDeBase64(b64) {
    var bin = atob(String(b64).replace(/\s/g, ''));
    var bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder('utf-8').decode(bytes);
  }

  function lerArquivoRepo(caminho, ref, token) {
    return github('/contents/' + caminho.split('/').map(encodeURIComponent).join('/') + '?ref=' + encodeURIComponent(ref), {}, token)
      .then(function (c) { return JSON.parse(textoDeBase64(c.content)); });
  }

  // Um commit com todas as alterações da fila, aplicadas sobre a versão mais nova dos arquivos.
  function commitar(lote, token, tentativa) {
    var ref = '/git/ref/heads/' + encodeURIComponent(repo.branch);
    var shaPai;
    var mudados = {};
    lote.forEach(function (op) { mudados[op.fonte] = true; });
    var nomes = Object.keys(mudados);
    var novas = {};
    return github(ref, {}, token).then(function (r) {
      shaPai = r.object.sha;
      return github('/git/commits/' + shaPai, {}, token);
    }).then(function (commit) {
      return Promise.all(nomes.map(function (f) { return lerArquivoRepo(repo.prefix + FONTES[f], shaPai, token); })).then(function (listas) {
        nomes.forEach(function (f, i) {
          novas[f] = lote.filter(function (op) { return op.fonte === f; }).reduce(aplicarEm, listas[i]);
        });
        return github('/git/trees', {metodo: 'POST', corpo: {
          base_tree: commit.tree.sha,
          tree: nomes.map(function (f) {
            return {path: repo.prefix + FONTES[f], mode: '100644', type: 'blob', content: JSON.stringify(novas[f], null, 1) + '\n'};
          }),
        }}, token);
      });
    }).then(function (arvore) {
      return github('/git/commits', {metodo: 'POST', corpo: {
        message: 'Painel: atualiza dados (' + lote.length + (lote.length === 1 ? ' alteração' : ' alterações') + ')',
        tree: arvore.sha,
        parents: [shaPai],
      }}, token);
    }).then(function (novo) {
      return github('/git/refs/heads/' + encodeURIComponent(repo.branch), {metodo: 'PATCH', corpo: {sha: novo.sha, force: false}}, token);
    }).then(function () {
      return novas;
    }, function (e) {
      // Outra pessoa salvou no meio do caminho: refaz sobre a versão nova.
      if ((e.status === 409 || e.status === 422) && tentativa < 3) return commitar(lote, token, tentativa + 1);
      throw e;
    });
  }

  async function salvarLote(ops) {
    if (!gravavel) throw new Error('Edição indisponível nesta publicação.');
    var novas;
    if (siteApi) {
      var resposta = await fetch(endereco('api/registros'), {
        method: 'POST', headers: {'content-type':'application/json'}, body: JSON.stringify(ops),
      });
      var resultado = await resposta.json();
      if (!resposta.ok) throw new Error(resultado.erro || 'Falha ao salvar.');
      novas = resultado.registros;
    } else {
      var token = pedirToken();
      if (!token) throw new Error('Gravação cancelada. Informe o token de edição.');
      try {
        novas = (await commitar(ops.map(function (op) {
          return Object.assign({}, op, {fonte:'registros'});
        }), token, 0)).registros;
      } catch (erro) {
        if (erro.status === 401) guardarToken('');
        throw erro;
      }
    }
    fontes.registros = {status:'ok', data:novas};
    if (iniciado) atualizar(false);
    return novas;
  }
  window.mk6Salvar = salvarLote;
  window.mk6PodeEditar = function () { return gravavel; };

  window.claude = window.claude || {};
  window.claude.use = function (nome) {
    if (nome !== 'db') return Promise.reject(new Error('Recurso indisponível.'));
    return Promise.resolve({
      available: gravavel,
      doc: function (caminho) {
        var id = caminho.slice(caminho.lastIndexOf('/') + 1);
        if (!COLECAO_FONTE[caminho.slice(0, caminho.lastIndexOf('/'))] || !id) throw new Error('Coleção inválida.');
        return {
          set: function (dados) { return salvarLote([{acao:'set',id:id,dados:dados}]); },
          delete: function () { return salvarLote([{acao:'delete',id:id}]); },
        };
      },
    });
  };

  function endereco(caminho) { return new URL(caminho, document.baseURI).href; }
  function enderecoPainel(nome) {
    var url = new URL(nome, endereco(PASTA_PAINEL));
    if (VERSAO_APP && url.origin === location.origin) url.searchParams.set('v', VERSAO_APP);
    return url.href;
  }

  function lerTexto(caminho) {
    var url = new URL(endereco(caminho));
    if (VERSAO_APP && url.origin === location.origin) url.searchParams.set('v', VERSAO_APP);
    return fetch(url, {cache: 'no-cache'}).then(function (r) {
      if (!r.ok) throw new Error(caminho + ': ' + r.status);
      return r.text();
    });
  }
  function lerJson(caminho) { return lerTexto(caminho).then(function (t) { return JSON.parse(t); }); }

  function carregarCss(href) {
    return new Promise(function (ok) {
      var link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = href;
      link.onload = ok;
      link.onerror = ok;
      document.head.appendChild(link);
    });
  }

  function executarScript(origem) {
    return new Promise(function (ok) {
      var s = document.createElement('script');
      if (origem.src) {
        s.src = origem.src;
        s.async = false;
        s.onload = ok;
        s.onerror = function () { console.error('[painel] não carregou ' + origem.src); ok(); };
        document.body.appendChild(s);
      } else {
        s.textContent = origem.texto;
        document.body.appendChild(s);
        ok();
      }
    });
  }

  function mostrarFalha(raiz) {
    var p = document.createElement('p');
    p.className = 'motor-falha';
    p.textContent = 'Não foi possível carregar o painel. Abra-o pelo endereço do site (GitHub Pages): aberto direto do computador, o navegador bloqueia a leitura dos dados.';
    raiz.replaceChildren(p);
  }

  var ultimaLargura = 0;
  var esperaResize = null;
  function aoMudarLargura() {
    var raiz = document.getElementById('dash-root');
    var w = raiz ? raiz.clientWidth : window.innerWidth;
    if (w === ultimaLargura) return;
    ultimaLargura = w;
    document.querySelectorAll('[data-draw]').forEach(function (el) {
      if (!desenhados.has(el) || !el.querySelector('svg')) return;
      if (larguras.get(el) !== el.clientWidth) desenhar(el);
    });
    avisarOuvintes();
  }

  // Descobre o repositório: config.json, ou o endereço do GitHub Pages (dono.github.io/repositorio).
  function descobrirRepo(cfg) {
    cfg = cfg || {};
    var branch = String(cfg.branch || 'main');
    if (cfg.owner && cfg.repo) return {owner: String(cfg.owner), repo: String(cfg.repo), branch: branch, prefix: String(cfg.prefix || 'closers/')};
    var m = /^([a-z0-9-]+)\.github\.io$/i.exec(location.hostname);
    if (!m) return null;
    var seg = location.pathname.split('/').filter(Boolean)[0] || '';
    var nome = seg && seg.indexOf('.') < 0 ? decodeURIComponent(seg) : m[1] + '.github.io';
    return {owner: m[1], repo: nome, branch: branch, prefix: String(cfg.prefix || 'closers/')};
  }

  // Lê os números direto do repositório (sempre a versão mais nova); se não der, lê os arquivos do site.
  function carregarDados() {
    var ids = Object.keys(FONTES);
    function juntar(lista) {
      var dados = {};
      ids.forEach(function (id, i) { dados[id] = (Array.isArray(lista[i]) ? lista[i] : []).slice().sort(porId); });
      return dados;
    }
    function opcional(id, promessa) {
      return OPCIONAIS[id] ? promessa.catch(function () { return []; }) : promessa;
    }
    function arquivos() {
      return Promise.all(ids.map(function (id) { return opcional(id, lerJson(FONTES[id])); })).then(juntar);
    }
    if (!repo) return arquivos();
    var token = lerToken();
    return Promise.all(ids.map(function (id) { return opcional(id, lerArquivoRepo(repo.prefix + FONTES[id], repo.branch, token)); })).then(juntar, function (e) {
      if (e && e.status === 401) guardarToken('');
      console.warn('[painel] leitura pela API do GitHub falhou; usando os arquivos do site.', e);
      return arquivos();
    });
  }

  function montar() {
    var raiz = document.getElementById('dash-root');
    var configurar = window.mk6Acesso.abrir(raiz).then(function (registros) {
      return {registros:registros};
    });
    var pedidos = [lerTexto(PASTA_PAINEL + 'index.html'), lerJson(ARQUIVO_PARAMS), configurar];

    Promise.all(pedidos).then(function (r) {
      padroes = r[1] || {};
      parametros = copia(padroes);
      Object.keys(FONTES).forEach(function (id) { fontes[id] = {status: 'ok', data: r[2][id] || []}; });

      var modelo = document.createElement('template');
      modelo.innerHTML = r[0];
      var frag = modelo.content;

      var estilos = Array.prototype.map.call(frag.querySelectorAll('link[rel="stylesheet"][href]'), function (l) {
        var href = enderecoPainel(l.getAttribute('href'));
        l.remove();
        return href;
      });
      var scripts = Array.prototype.map.call(frag.querySelectorAll('script'), function (s) {
        var item = s.hasAttribute('src') ? {src: enderecoPainel(s.getAttribute('src'))} : {texto: s.textContent};
        s.remove();
        return item;
      });

      return Promise.all(estilos.map(carregarCss)).then(function () {
        raiz.replaceChildren(frag);
        return scripts.reduce(function (fila, item) {
          return fila.then(function () { return executarScript(item); });
        }, Promise.resolve());
      });
    }).then(function () {
      iniciado = true;
      atualizar(true);
      if (typeof window.mk6Acesso.acompanhar === 'function') {
        window.mk6Acesso.acompanhar(function (registros) {
          fontes.registros = {status: 'ok', data: registros};
          atualizar(false);
        });
      }
      ultimaLargura = raiz.clientWidth;
      window.addEventListener('resize', function () {
        clearTimeout(esperaResize);
        esperaResize = setTimeout(aoMudarLargura, 120);
      });
    }).catch(function (erro) {
      console.error('[painel]', erro);
      mostrarFalha(raiz);
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', montar);
  else montar();
})();
