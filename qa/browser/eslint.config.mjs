import security from 'eslint-plugin-security';

export default [{
  files:['dist/**/*.js','scripts/**/*.mjs','windows/**/*.mjs','qa/browser-*.mjs'],
  plugins:{security},
  rules:{
    'no-eval':'error',
    'no-implied-eval':'error',
    'no-new-func':'error',
    'security/detect-eval-with-expression':'error',
    'security/detect-new-buffer':'error',
    'security/detect-child-process':'error',
    'security/detect-non-literal-require':'error',
    'security/detect-non-literal-regexp':'warn',
    'security/detect-non-literal-fs-filename':'warn',
    'security/detect-unsafe-regex':'warn',
    'security/detect-possible-timing-attacks':'warn',
    'security/detect-disable-mustache-escape':'error',
    'security/detect-no-csrf-before-method-override':'error',
    'security/detect-bidi-characters':'error'
  }
}];
