import re,sys
p=sys.argv[1]; s=open(p).read()
s=re.sub(r"<<<<<<< [^\n]*\n(.*?)=======\n(.*?)>>>>>>> [^\n]*\n", lambda m: m.group(1).rstrip("\n")+"\n\n"+m.group(2), s, flags=re.S)
starts=[m.start() for m in re.finditer(r"(?m)^## D-\d+", s)]
pre=s[:starts[0]]
secs=[s[a:b].rstrip("\n")+"\n\n" for a,b in zip(starts, starts[1:]+[len(s)])]
secs.sort(key=lambda x:int(re.match(r"## D-(\d+)",x).group(1)))
open(p,"w").write((pre+"".join(secs)).rstrip("\n")+"\n")
