import re,glob,os,sys
# Статическая проверка: все ли импорты '@/...' и относительные указывают на существующие файлы, нет ли неиспользуемых импортов
bad=[]
exts=['','.ts','.tsx','/index.ts','/index.tsx']
for f in glob.glob('src/**/*.ts*',recursive=True):
    s=open(f).read()
    for m in re.finditer(r"import\s+(?:type\s+)?(?:(\w+)\s*,?\s*)?(?:\{([^}]*)\})?\s*from\s*'([^']+)'",s):
        spec=m.group(3)
        base=None
        if spec.startswith('@/'): base='src/'+spec[2:]
        elif spec.startswith('.'): base=os.path.normpath(os.path.join(os.path.dirname(f),spec))
        if base:
            clean=base.split('?')[0]
            if not any(os.path.exists(clean+e) and os.path.isfile(clean+e) for e in exts): bad.append((f,'нет файла',spec))
        names=[]
        if m.group(1): names.append(m.group(1))
        if m.group(2): names+=[x.strip().split(' as ')[-1].replace('type ','').strip() for x in m.group(2).split(',') if x.strip()]
        body=s[m.end():]
        for n in names:
            if not re.search(r'\b'+re.escape(n)+r'\b',body): bad.append((f,'неиспользуемый импорт',n))
print('проблем:',len(bad))
for b in bad: print(' ',b)
sys.exit(1 if bad else 0)
