/* WR Rotina+ — BR Code Pix estático (EMV QRCPS-MPM). Sem dependências. */
(function (root) {
  'use strict';
  function strip(s) { return String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, ''); }
  function tlv(id, v) { v = String(v); return id + String(v.length).padStart(2, '0') + v; }
  function crc16(str) {
    var crc = 0xFFFF;
    for (var i = 0; i < str.length; i++) {
      crc ^= str.charCodeAt(i) << 8;
      for (var j = 0; j < 8; j++) crc = (crc & 0x8000) ? ((crc << 1) ^ 0x1021) & 0xFFFF : (crc << 1) & 0xFFFF;
    }
    return crc.toString(16).toUpperCase().padStart(4, '0');
  }
  function validCPF(d) {
    if (d.length !== 11 || /^(\d)\1+$/.test(d)) return false;
    for (var t = 9; t < 11; t++) {
      var s = 0; for (var i = 0; i < t; i++) s += d[i] * (t + 1 - i);
      if (((s * 10) % 11) % 10 !== Number(d[t])) return false;
    }
    return true;
  }
  function validCNPJ(d) {
    if (d.length !== 14 || /^(\d)\1+$/.test(d)) return false;
    for (var t = 12; t < 14; t++) {
      var w = t === 12 ? [5,4,3,2,9,8,7,6,5,4,3,2] : [6,5,4,3,2,9,8,7,6,5,4,3,2], s = 0;
      for (var i = 0; i < t; i++) s += d[i] * w[i];
      var r = s % 11; if ((r < 2 ? 0 : 11 - r) !== Number(d[t])) return false;
    }
    return true;
  }
  /* Normaliza a chave conforme o tipo; retorna {ok, chave, erro}. */
  function normalizeKey(tipo, raw) {
    var v = String(raw || '').trim();
    if (!v) return { ok: false, erro: 'Informe a chave Pix.' };
    var t = String(tipo || '');
    var dig = v.replace(/\D/g, '');
    if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v)) return { ok: true, chave: v.toLowerCase() };
    if (v.indexOf('@') > 0) {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) || v.length > 77) return { ok: false, erro: 'E-mail inválido.' };
      return { ok: true, chave: v.toLowerCase() };
    }
    if (/^\+/.test(v) && dig.length >= 12 && dig.length <= 14) return { ok: true, chave: '+' + dig };
    if (t.indexOf('CPF') === 0 || t.indexOf('CNPJ') >= 0) {
      if (validCPF(dig) || validCNPJ(dig)) return { ok: true, chave: dig };
      return { ok: false, erro: 'CPF/CNPJ inválido.' };
    }
    if (t === 'Celular') {
      if (dig.length === 11 || (dig.length === 13 && dig.slice(0, 2) === '55')) return { ok: true, chave: '+55' + dig.slice(-11) };
      if (dig.length === 10) return { ok: true, chave: '+55' + dig };
      return { ok: false, erro: 'Celular inválido (use DDD + número).' };
    }
    if (validCPF(dig) || validCNPJ(dig)) return { ok: true, chave: dig };
    return { ok: false, erro: 'Chave Pix inválida para o tipo escolhido.' };
  }
  function clean(s, max) { return strip(s).toUpperCase().replace(/[^A-Z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max); }
  /* p: {tipo, chave, nome, cidade, valor, txid} → {ok, payload, erro} */
  function build(p) {
    var k = normalizeKey(p.tipo, p.chave);
    if (!k.ok) return k;
    var nome = clean(p.nome, 25), cidade = clean(p.cidade, 15);
    if (!nome) return { ok: false, erro: 'Informe o nome do recebedor.' };
    if (!cidade) return { ok: false, erro: 'Informe a cidade do recebedor.' };
    var gui = tlv('00', 'br.gov.bcb.pix') + tlv('01', k.chave);
    if (gui.length > 99) return { ok: false, erro: 'Chave Pix muito longa.' };
    var out = tlv('00', '01') + tlv('01', '11') + tlv('26', gui) + tlv('52', '0000') + tlv('53', '986');
    var valor = Number(p.valor);
    if (valor > 0) {
      if (valor > 9999999999.99) return { ok: false, erro: 'Valor inválido.' };
      out += tlv('54', valor.toFixed(2));
    }
    var txid = String(p.txid || '').replace(/[^A-Za-z0-9]/g, '').slice(0, 25) || '***';
    out += tlv('58', 'BR') + tlv('59', nome) + tlv('60', cidade) + tlv('62', tlv('05', txid)) + '6304';
    return { ok: true, payload: out + crc16(out) };
  }
  var api = { build: build, crc16: crc16, normalizeKey: normalizeKey };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.WRPix = api;
})(typeof window !== 'undefined' ? window : globalThis);
