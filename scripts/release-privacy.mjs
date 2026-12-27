import {createHash} from 'node:crypto';

// These are the only binary files in the source preview. A change to either
// image or to the upstream contact list requires a fresh metadata review.
const wordmark='1de468a8b25bdf7a04a08e2b9a09abeb399590834f329a0b6caa32b9699516ca';
const reviewed=new Map([
  ['dist/wordmark.png',wordmark],['windows/wordmark.png',wordmark],
  ['windows/flowwrite.ico','b329798be8a84cb90f2c8d69d6dd68cc5b684bf58c51ea6a744d528a84ff854b'],
  ['dist/data/SCOWL-README.txt','901a68f2992018a1d0d07e437d41a2a0d4405f701cfef887c5b1ea6e52f49e54']
]);
const sensitive=[
  /(?:^|\/)(?:\.git|\.openai|node_modules|\.env[^/]*|\.npmrc|id_rsa|id_ed25519)(?:\/|$)/i,
  /\.(?:acl|dic|exc|tsv|pfx|p12|p8|pem|key|exe|dll|log|bak|zip|pdb|jks|kdbx|snk)$/i,
  /(?:^|\/)(?:flowwrite|untied-type)-words[^/]*\.json$/i
];
const markers=[
  /\b[a-z]:[\\/]+(?:Users|Documents and Settings)[\\/]+|\/(?:Users|home)\/[^/\s]+\/|\\\\[^\\\s]+\\Users\\/i,
  /-----BEGIN [A-Z ]{0,32}PRIVATE KEY-----/,
  /^personal(?:-keep)?\t/m,
  /https?:\/\/[^\s/:@"']{1,128}(?::[^\s/@"']{0,255})?@/i,
  /\b(?:gh[pousr]_|github_pat_)[a-zA-Z0-9_]{24,}/,
  /[\u0000\u202a-\u202e\u2066-\u2069]/
];

export function checkSource(name,bytes) {
  // Reject without printing the suspect value, even in hosted build logs.
  if(!/^[a-zA-Z0-9_./-]+$/.test(name)||name.startsWith('/')||
      name.split('/').some(part=>!part||part==='..'||part==='.')||
      sensitive.some(pattern=>pattern.test(name)))throw Error('Private or unexpected source path');
  if(reviewed.has(name)){
    if(createHash('sha256').update(bytes).digest('hex')!==reviewed.get(name))
      throw Error('A release asset needs another metadata review');
    return;
  }
  const text=new TextDecoder('utf-8',{fatal:true}).decode(bytes);
  if(markers.some(pattern=>pattern.test(text)))throw Error('Private data marker or unsafe text');
  // Permit documentation and test addresses only under reserved domains.
  if(text.includes('@')){
    for(const match of text.matchAll(/[\w.+-]{1,64}@([\w.-]{1,253}\.[a-z]{2,24})\b/gi)){
      if(!/^(?:example\.(?:org|com|net)|[\w.-]+\.(?:test|invalid|example))$/i.test(match[1]))
        throw Error('Unexpected email address');
    }
  }
}
