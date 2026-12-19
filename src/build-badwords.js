// Génère src/badwords-data.json : la liste des mots interdits dans 28 langues.
// Source : le paquet `naughty-words` (listes LDNOOBW). À relancer avec `npm run build-badwords`.
//
// Le serveur est en anglais : un mot étranger qui est aussi un mot anglais courant
// (« fan » en suédois, « stake », « con », « bite »…) est retiré pour ne pas sanctionner à tort.
const fs = require('fs');
const path = require('path');
const lists = require('naughty-words');
const english = new Set(require('an-array-of-english-words'));

// Mots anglais trop doux ou trop ambigus pour être sanctionnés automatiquement.
const MILD = new Set(
  'ass butt sex sexy sexo nude suck sucks snatch escort grope twinkie spunk sexual erotic erotism kinky busty horny panties panty topless nipple nipples penis vagina vulva rectum semen anus anal fecal viagra cialis playboy swinger lolita eunuch voyeur bondage sadism sodomy tit tits boob boobs pubes nudity domination dominatrix fingering fisting kinkster pissing strip stripclub swastika escorts sexuality sexually sexcam nsfw bbw'.split(
    ' ',
  ),
);
const MILD_PHRASES = new Set(['tied up', 'girl on', 'god damn', 'girl on top', 'girls gone wild', 'big black', 'jail bait', 'make me come', 'pleasure chest', 'style doggy']);
// Prénoms et mots innocents absents du dictionnaire anglais.
const EXTRA_SAFE = new Set(
  'anita johny regina del aso gol trio drogas idiota amador calice franc pele nazi sm xx pompa balle hol satan sega vacca saco pau panna muna bobo maal molo pano pico pok sas rov topa gote kur drol knor kont reet mof pitt cono asno meuf zizi suce byk uboy scat'.split(
    ' ',
  ),
);

// Écritures sans espaces entre les mots : recherche à l'intérieur du texte plutôt que mot par mot.
const NO_SPACE_LANGS = new Set(['zh', 'ja', 'th', 'ko']);

const strip = (s) =>
  s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .trim();

const words = new Set();
const phrases = new Set();
const substrings = new Set();
const stats = {};

for (const [lang, list] of Object.entries(lists)) {
  let kept = 0;
  for (const raw of list) {
    const w = strip(raw);
    if (!w || /^[\p{P}\p{S}\p{Extended_Pictographic}]+$/u.test(w)) continue;
    const latin = /^[a-z0-9 '&-]+$/.test(w);

    if (NO_SPACE_LANGS.has(lang) && !latin) {
      if ([...w].length >= 2) {
        substrings.add(w);
        kept++;
      }
      continue;
    }
    if (/\s/.test(w)) {
      if (!MILD_PHRASES.has(w)) {
        phrases.add(w.replace(/\s+/g, ' '));
        kept++;
      }
      continue;
    }
    if (w.length <= 2 || MILD.has(w) || EXTRA_SAFE.has(w)) continue;
    if (lang !== 'en' && latin && english.has(w) && !lists.en.includes(w)) continue;
    words.add(w);
    kept++;
  }
  stats[lang] = kept;
}

const out = { words: [...words].sort(), phrases: [...phrases].sort(), substrings: [...substrings].sort() };
fs.writeFileSync(path.join(__dirname, 'badwords-data.json'), JSON.stringify(out));
console.log(Object.entries(stats).map(([l, n]) => `${l}:${n}`).join(' '));
console.log(`✅ ${out.words.length} mots, ${out.phrases.length} expressions, ${out.substrings.length} termes (chinois, japonais, thaï, coréen)`);
