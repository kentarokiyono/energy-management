#!/usr/bin/env python3
"""Daylight Map Distribution v1.58 (OSM 2024-11, © OpenStreetMap contributors, ODbL) の way のうち、ルートの箱の中の道のタグ → tools/real-cache/daylight/turn-lanes.json (turn:lanes のある物)

 Overpass API につながらない所で使う。S3 の Parquet (155 GB) から必要な列だけを読む (約 45 GB・15〜25 分。途中で止めても続きから)
 使い方: python3 tools/scan_daylight_lanes.py [秒 = 1600]
"""
import re,os,sys,json,time,glob,urllib.request,concurrent.futures as cf,numpy as np,pyarrow.parquet as pq,pyarrow as pa,io,ssl
ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
B="https://daylight-openstreetmap.s3.us-west-2.amazonaws.com/"; ctx=ssl.create_default_context(cafile=os.environ.get("SSL_CERT_FILE"))
K=[]
OUT=os.path.join(ROOT,"tools","real-cache","daylight","ways"); os.makedirs(OUT,exist_ok=True)
def get(k,a,b):
    for t in range(6):
        try:
            with urllib.request.urlopen(urllib.request.Request(B+k,headers={"Range":f"bytes={a}-{b-1}"}),context=ctx,timeout=60) as r: d=r.read()
            if len(d)==b-a: return d
        except Exception as e: err=e
        time.sleep(1.5*(t+1))
    raise err
class Sparse(io.RawIOBase):   # 必要な列だけ先に取り、pyarrow に渡す
    def __init__(s,size,k=None): s.size_=size; s.k=k; s.p=0; s.c=[]
    def put(s,a,d): s.c.append((a,a+len(d),d))
    def readable(s): return True
    def seekable(s): return True
    def seek(s,o,w=0): s.p=o if w==0 else s.p+o if w==1 else s.size_+o; return s.p
    def tell(s): return s.p
    def read(s,n=-1):
        n=s.size_-s.p if n<0 else n
        for a,b,d in s.c:
            if a<=s.p and s.p+n<=b: r=d[s.p-a:s.p-a+n]; s.p+=n; return r
        a=s.p; m=max(n,1<<16); b=min(a+m,s.size_); s.c.append((a,b,get(s.k,a,b))); return s.read(n)
def rng(c): st=c.dictionary_page_offset or c.data_page_offset; st=min(st,c.data_page_offset); return st,st+c.total_compressed_size
def meta(kv):
    k,z=kv; t=get(k,z-3_000_000,z); f=Sparse(z,k); f.put(z-3_000_000,t); return pq.ParquetFile(f).metadata,t
def one(a):
    k,z,m,t,g=a; dst=f"{OUT}/{k.rsplit('_',1)[1]}_{g}.json"
    if os.path.exists(dst): return 0
    rg=m.row_group(g); ix={rg.column(i).path_in_schema:i for i in range(m.num_columns)}; f=Sparse(z,k); f.put(z-3_000_000,t); n=0
    for c in ("min_lon",):
        a0,b0=rng(rg.column(ix[c])); f.put(a0,get(k,a0,b0)); n+=b0-a0
    P=pq.ParquetFile(f); x=P.read_row_group(g,columns=["min_lon"],use_threads=False).column(0).to_numpy(); hit=np.flatnonzero((x>130.8)&(x<138.95))
    if len(hit):
        cs=[rng(rg.column(ix[c])) for c in ("id","min_lat","max_lon","max_lat")]+[(rng(rg.column(ix["tags.key_value.key"]))[0],rng(rg.column(ix["tags.key_value.value"]))[1])]
        for a0,b0 in cs: f.put(a0,get(k,a0,b0)); n+=b0-a0
        T=P.read_row_group(g,columns=["id","tags","min_lon","min_lat","max_lon","max_lat"],use_threads=False).take(pa.array(hit)); y=T["min_lat"].to_numpy(); T=T.filter(pa.array((y>-35.1)&(y<-12.3)))
        o=[[r["id"],dict(r["tags"]),r["min_lon"],r["min_lat"],r["max_lon"],r["max_lat"]] for r in T.to_pylist() if any(q[0]=="highway" for q in r["tags"])]
    else: o=[]
    json.dump(o,open(dst+"~","w")); os.replace(dst+"~",dst); return n
if __name__=="__main__":
    x=urllib.request.urlopen(B+"?list-type=2&max-keys=1000&prefix=parquet/osm_features/release=v1.58/type=way/",context=ctx,timeout=60).read().decode(); K=[(a,int(b)) for a,b in re.findall(r"<Key>([^<]*)</Key>.*?<Size>(\d+)",x)]
    print(len(K),sum(z for _,z in K)/1e9,"GB"); lim=float(sys.argv[1]) if len(sys.argv)>1 else 1600; t0=time.time()
    with cf.ThreadPoolExecutor(16) as ex: M=list(ex.map(meta,K))
    J=[(k,z,m,t,g) for (k,z),(m,t) in zip(K,M) for g in range(m.num_row_groups)]; todo=[j for j in J if not os.path.exists(f"{OUT}/{j[0].rsplit('_',1)[1]}_{j[4]}.json")]
    print(len(J),"残り",len(todo),round(time.time()-t0),"s",flush=True); by=0; n=0
    ex=cf.ThreadPoolExecutor(10); it=iter(todo); run=set()
    for j in it:
        run.add(ex.submit(one,j))
        if len(run)>=10:
            d,run=cf.wait(run,return_when=cf.FIRST_COMPLETED); by+=sum(q.result() for q in d); n+=len(d)
        if time.time()-t0>lim: break
    for q in run: by+=q.result(); n+=1
    print(n,"個",round(by/1e9,2),"GB",round(time.time()-t0),"s")
    T=[dict(id=r[0],tags={k:v for k,v in r[1].items() if k in("highway","name","lanes","oneway") or k.startswith("turn:lanes")},bbox=r[2:]) for f in sorted(glob.glob(OUT+"/*.json")) for r in json.load(open(f)) if any(k.startswith("turn:lanes") for k in r[1])]
    json.dump(T,open(os.path.join(OUT,"..","turn-lanes.json"),"w"),ensure_ascii=False); print("turn:lanes",len(T))
