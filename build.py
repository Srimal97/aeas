s=open('src/index.src.html').read();e=open('src/engine.js').read()
assert '</script' not in e
open('index.html','w').write(s.replace('/*ENGINE*/',e))
