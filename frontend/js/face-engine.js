// =====================================================
// MedControl — câmera e reconhecimento facial (face-api.js, no navegador)
// O navegador só GERA o descritor do rosto (128 números). Quem COMPARA
// e decide é o servidor — veja backend/utils/face.js.
//
// Se uma fonte da internet falhar, tenta outra automaticamente.
// =====================================================
const FONTES = [
  { nome: 'jsdelivr', script: 'https://cdn.jsdelivr.net/npm/@vladmandic/face-api@1.7.13/dist/face-api.js', modelos: 'https://cdn.jsdelivr.net/npm/@vladmandic/face-api@1.7.13/model' },
  { nome: 'unpkg', script: 'https://unpkg.com/@vladmandic/face-api@1.7.13/dist/face-api.js', modelos: 'https://unpkg.com/@vladmandic/face-api@1.7.13/model' },
  { nome: 'github', script: null, modelos: 'https://raw.githubusercontent.com/vladmandic/face-api/master/model' },
];

function carregarScript(src) {
  return new Promise((ok, falha) => {
    const s = document.createElement('script');
    s.src = src;
    s.onload = ok;
    s.onerror = () => falha(new Error('bloqueado ou sem internet'));
    document.head.appendChild(s);
  });
}

function comTimeout(promessa, ms, msg) {
  return Promise.race([promessa, new Promise((_, rej) => setTimeout(() => rej(new Error(msg)), ms))]);
}

async function prepararBackend() {
  try { await faceapi.tf.setBackend('webgl'); } catch (_) { try { await faceapi.tf.setBackend('cpu'); } catch (__) { /* usa o padrão */ } }
  try { await faceapi.tf.ready(); } catch (_) { /* segue */ }
}

const Engine = {
  state: 'idle', p: null, fonte: '', erro: '',
  init() {
    if (this.p) return this.p;
    this.state = 'loading';
    this.erro = '';
    badge();
    this.p = (async () => {
      const erros = [];
      for (const fonte of FONTES) {
        try {
          if (typeof faceapi === 'undefined') {
            if (!fonte.script) throw new Error('a biblioteca de IA não carregou');
            await comTimeout(carregarScript(fonte.script), 15000, 'demorou demais');
          }
          await prepararBackend();
          await comTimeout(Promise.all([
            faceapi.nets.tinyFaceDetector.loadFromUri(fonte.modelos),
            faceapi.nets.faceLandmark68Net.loadFromUri(fonte.modelos),
            faceapi.nets.faceRecognitionNet.loadFromUri(fonte.modelos),
          ]), 30000, 'demorou demais para baixar os modelos');
          this.state = 'ready';
          this.fonte = fonte.nome;
          break;
        } catch (e) {
          erros.push(`${fonte.nome}: ${e.message}`);
        }
      }
      if (this.state !== 'ready') {
        this.state = 'error';
        this.erro = erros.join(' | ');
        this.p = null; // permite tentar de novo
        console.error('[face-engine] falha ao carregar a IA:', this.erro);
      }
      badge();
    })();
    return this.p;
  },
};

function badge() {
  const elem = $('engineNote');
  if (!elem) return;
  const t = { idle: 'Biometria: aguardando', loading: 'Biometria: carregando…', ready: 'Biometria: pronta', error: 'Biometria indisponível' }[Engine.state];
  elem.innerHTML = `<span class="dot ${Engine.state}"></span>${t}`;
}

// inputSize maior + limite mais baixo = detecta o rosto com mais facilidade
const det = () => new faceapi.TinyFaceDetectorOptions({ inputSize: 320, scoreThreshold: 0.3 });

const fc = { active: false, ok: false, busy: false, stream: null, timer: null, res: null };

// Abre a câmera e devolve o descritor do rosto (array de 128 números) ou null se cancelar/falhar.
function captureFace(title, desc) {
  return new Promise(async (res) => {
    fc.res = res; fc.active = true; fc.busy = false; fc.ok = false;
    $('faceTitle').textContent = title;
    $('faceDesc').textContent = desc || '';
    $('faceShoot').disabled = true;
    $('faceBackdrop').classList.add('show');
    $('faceStatus').textContent = 'Iniciando câmera...';

    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        toast('A câmera só funciona em endereço seguro (https) ou em localhost.');
        return finishFace(null);
      }
      fc.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } } });
      const v = $('faceVideo');
      v.srcObject = fc.stream;
      await v.play();
    } catch (_) {
      toast('Não foi possível acessar a câmera. Permita o acesso no navegador.');
      return finishFace(null);
    }

    if (await carregarIA()) iniciarDeteccao();
  });
}

// Carrega a IA mostrando o resultado NA PRÓPRIA JANELA (não fecha sozinha: assim dá para ver o motivo)
async function carregarIA() {
  $('faceStatus').textContent = 'Carregando a IA de reconhecimento (pode levar alguns segundos)...';
  $('faceShoot').disabled = true;
  await Engine.init();
  if (!fc.active) return false; // cancelado enquanto carregava
  if (Engine.state !== 'ready') {
    $('faceStatus').textContent = `Não foi possível carregar a IA de reconhecimento. Verifique a internet. (${Engine.erro})`;
    $('faceShoot').textContent = 'Tentar de novo';
    $('faceShoot').disabled = false;
    return false;
  }
  $('faceShoot').textContent = 'Confirmar Biometria';
  return true;
}

function iniciarDeteccao() {
  // O canvas precisa ter o mesmo tamanho do vídeo, senão o quadrado verde sai deslocado
  const v = $('faceVideo'), o = $('faceOv');
  o.width = v.videoWidth || 640;
  o.height = v.videoHeight || 480;
  $('faceStatus').textContent = 'Enquadre o rosto no centro';
  faceLoop();
}

async function faceLoop() {
  if (!fc.active) return;
  try {
    const v = $('faceVideo'), o = $('faceOv'), g = o.getContext('2d');
    if (v.readyState >= 2 && v.videoWidth > 0) {
      const d = await faceapi.detectAllFaces(v, det());
      if (!fc.active) return; // cancelado enquanto detectava
      g.clearRect(0, 0, o.width, o.height);
      fc.ok = d.length === 1;
      $('faceShoot').disabled = !fc.ok;
      if (fc.ok) {
        g.strokeStyle = '#2fd08f';
        g.lineWidth = 3;
        g.strokeRect(d[0].box.x, d[0].box.y, d[0].box.width, d[0].box.height);
        $('faceStatus').textContent = 'Rosto detectado! Clique para confirmar.';
      } else {
        $('faceStatus').textContent = d.length > 1 ? 'Muitos rostos na câmera' : 'Não vejo seu rosto: olhe de frente, com boa iluminação';
      }
    }
  } catch (e) {
    $('faceStatus').textContent = `Erro na detecção: ${e.message}`;
    console.error('[face-engine]', e);
  }
  fc.timer = setTimeout(faceLoop, 150);
}

async function faceShoot() {
  if (fc.busy || !fc.active) return;
  if (Engine.state !== 'ready') {            // a IA tinha falhado: tenta carregar de novo
    fc.busy = true;
    if (await carregarIA()) iniciarDeteccao();
    fc.busy = false;
    return;
  }
  fc.busy = true;
  $('faceStatus').textContent = 'Processando biometria...';
  try {
    const r = await faceapi.detectAllFaces($('faceVideo'), det()).withFaceLandmarks().withFaceDescriptors();
    if (r.length === 1) return finishFace(Array.from(r[0].descriptor));
    toast('Tente novamente, fixando o rosto.');
  } catch (e) {
    console.error('[face-engine]', e);
    toast('Falha ao processar o rosto. Tente novamente.');
  } finally {
    fc.busy = false;
  }
}

function finishFace(descritor) {
  fc.active = false;
  clearTimeout(fc.timer);
  if (fc.stream) fc.stream.getTracks().forEach((t) => t.stop());
  fc.stream = null;
  $('faceBackdrop').classList.remove('show');
  if (fc.res) { const r = fc.res; fc.res = null; r(descritor); }
}