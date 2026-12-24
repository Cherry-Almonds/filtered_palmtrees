#!/usr/bin/env python3
import json, sys
from pathlib import Path
from shapely.geometry import shape, box
from shapely.ops import unary_union
ROOT=Path(__file__).resolve().parent.parent
GROUPS={
"iceland":["Iceland"],"ireland":["Ireland"],"britain":["United Kingdom"],
"norway":["Norway"],"sweden":["Sweden"],"finland":["Finland"],"denmark":["Denmark"],
"netherlands":["Netherlands"],"belgium-luxembourg":["Belgium","Luxembourg"],
"france":["France"],"spain":["Spain"],"portugal":["Portugal"],
"germany":["Germany"],"austria":["Austria"],"czechoslovakia":["Czechia","Slovakia"],
"poland":["Poland"],"hungary":["Hungary"],"switzerland":["Switzerland"],
"italy":["Italy"],"yugoslavia":["Serbia","Croatia","Bosnia and Herz.","Montenegro","North Macedonia","Slovenia"],
"albania":["Albania"],"greece":["Greece"],"bulgaria":["Bulgaria"],"romania":["Romania"],
"estonia":["Estonia"],"latvia":["Latvia"],"lithuania":["Lithuania"],
"belarus":["Belarus"],"ukraine":["Ukraine"],"moldova":["Moldova"],
"russia-north":["Russia"],"russia-central":["Russia"],"russia-south":["Russia"],
"caucasus":["Georgia","Armenia","Azerbaijan"],"turkey":["Turkey"],
"morocco":["Morocco"],"algeria":["Algeria"],"tunisia":["Tunisia"],"libya":["Libya"],"egypt":["Egypt"],
"levant":["Syria","Lebanon","Israel","Palestine","Jordan"],"iraq":["Iraq"],
}
REGIONS={
"british-isles":["iceland","ireland","britain"],
"scandinavia":["norway","sweden","finland","denmark"],
"western-europe":["netherlands","belgium-luxembourg","france","spain","portugal"],
"central-europe":["germany","austria","czechoslovakia","poland","hungary","switzerland"],
"southern-europe":["italy","yugoslavia","albania","greece","bulgaria","romania"],
"eastern-europe":["estonia","latvia","lithuania","belarus","ukraine","moldova"],
"ussr":["russia-north","russia-central","russia-south","caucasus"],
"mediterranean":["turkey","morocco","algeria","tunisia","libya","egypt","levant","iraq"],
}
LON0,LON1,LAT1,LAT0=-25,65,72,12
W,H=1200,620
def proj(x,y): return ((x-LON0)/(LON1-LON0)*W,(LAT1-y)/(LAT1-LAT0)*H)
def ring(r):
 pts=[proj(x,y) for x,y in r.coords]
 return "M"+"L".join(f"{x:.1f},{y:.1f}" for x,y in pts)+"Z"
def path(g,ext=False):
 g=g.simplify(0.06,preserve_topology=True)
 polys=list(g.geoms) if g.geom_type=="MultiPolygon" else [g]
 out=[]
 for p in polys:
  if p.area<0.05: continue
  out.append(ring(p.exterior))
  if not ext:
   for r in p.interiors:
    if r.length>0.5: out.append(ring(r))
 return "".join(out)
def main():
 data=json.loads(Path(sys.argv[1]).read_text())
 countries={}
 for f in data["features"]:
  name=f["properties"].get("NAME") or f["properties"].get("name")
  countries[name]=shape(f["geometry"])
 geoms={}
 for tid,names in GROUPS.items():
  g=unary_union([countries[n] for n in names])
  if tid=="russia-north": g=g.intersection(box(28,58,65,72))
  if tid=="russia-central": g=g.intersection(box(28,48,65,58))
  if tid=="russia-south": g=g.intersection(box(28,38,65,48))
  geoms[tid]=g.intersection(box(LON0,LAT0,LON1,LAT1))
 paths={tid:path(g) for tid,g in geoms.items()}
 anchors={}
 for tid,g in geoms.items():
  p=g.representative_point(); x,y=proj(p.x,p.y); anchors[tid]={"x":round(x,1),"y":round(y,1)}
 borders={r:{"path":path(unary_union([geoms[t] for t in tids]).buffer(-0.08),True)} for r,tids in REGIONS.items()}
 adj={tid:[] for tid in GROUPS}; ids=list(GROUPS)
 for i,a in enumerate(ids):
  for b in ids[i+1:]:
   if geoms[a].intersection(geoms[b]).length>0.02 or geoms[a].distance(geoms[b])<0.35:
    adj[a].append(b); adj[b].append(a)
 # sea routes
 for a,b in [("britain","france"),("britain","norway"),("italy","libya"),("spain","morocco"),("greece","turkey"),("iceland","britain"),("denmark","norway"),("egypt","levant")]:
  if b not in adj[a]: adj[a].append(b); adj[b].append(a)
 out="// Generated from Natural Earth public-domain country geometry.\n"
 out+="export const EUROPE_TERRITORY_PATHS="+json.dumps(paths)+";\n"
 out+="export const EUROPE_TERRITORY_ANCHORS="+json.dumps(anchors)+";\n"
 out+="export const EUROPE_REGION_BORDERS="+json.dumps(borders)+";\n"
 out+="export const EUROPE_ADJACENCY="+json.dumps(adj)+";\n"
 (ROOT/"js/europe-map-shapes.js").write_text(out)
 print(len(paths),sum(len(v) for v in adj.values())//2)
if __name__=="__main__": main()
