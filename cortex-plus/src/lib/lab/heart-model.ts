// Şematik hacimler. +z öne, +x hastanın soluna bakar. Noktalar odacık
// merkezlerini, yollar dolaşım sırasını gösterir. Tıbbi ölçüm verisi yoktur.
type Vec = readonly [number, number, number];
type Shape = { center: Vec; size: Vec; lean: number };
const shapes: Shape[] = [
  { center: [-42,-36,7], size: [36,32,33], lean: .1 },
  { center: [-16,26,23], size: [41,48,30], lean: .46 },
  { center: [35,-42,-18], size: [36,30,32], lean: -.15 },
  { center: [36,28,-12], size: [36,57,38], lean: .14 },
  { center: [0,0,0], size: [86,91,57], lean: .28 },
];

function vertex(shape:Shape, row:number, col:number): Vec {
  const lat = Math.PI * (row / 8 - .5), lon = Math.PI * col / 6;
  const [x,y,z] = shape.center, [rx,ry,rz] = shape.size;
  const height = ry * Math.sin(lat);
  return [
    x + rx * Math.cos(lat) * Math.cos(lon) + shape.lean * height,
    y + height,
    z + rz * Math.cos(lat) * Math.sin(lon),
  ];
}

// Join each pair of rings once. The camera rotates around the same model,
// including the anchors of the selectable labels and flow paths.
const volumes = shapes.map(shape => Array.from({ length: 96 }, (_, i) => {
  const row = Math.floor(i / 12), col = i % 12;
  return [vertex(shape,row,col),vertex(shape,row+1,col),vertex(shape,row+1,col+1),vertex(shape,row,col+1)];
}));

export function heartModel(angle:number) {
  const yaw = angle * Math.PI / 180;
  const c = Math.cos(yaw), s = Math.sin(yaw);
  function project([x,y,z]:Vec) {
    return { x: 140 + x*c + z*s, y: 104+y, depth:z*c-x*s };
  }
  const centers = shapes.slice(0,4).map(shape => project(shape.center));
  const faces = volumes.flatMap((mesh, zone) => mesh.flatMap((quad, index) => {
    const vertices = quad.map(project);
    const [a,b,,d] = vertices;
    const nz = (b.x-a.x)*(d.y-a.y) - (b.y-a.y)*(d.x-a.x);
    if (nz <= 0) return [];
    const nx = (b.y-a.y)*(d.depth-a.depth) - (b.depth-a.depth)*(d.y-a.y);
    const ny = (b.depth-a.depth)*(d.x-a.x) - (b.x-a.x)*(d.depth-a.depth);
    const light = (.65*nz-.48*nx-.56*ny) / Math.hypot(nx,ny,nz);
    const hue = zone < 2 ? 212 : zone === 4 ? 346 : 6;
    const fill = 'hsl(' + hue + ' 65% ' + (69+19*light).toFixed(1) + '%)';
    const points = vertices.map(p=>p.x.toFixed(2)+","+p.y.toFixed(2)).join(" ");
    const depth = vertices.reduce((acc,p)=>acc+p.depth,0)/4;
    return [{key:zone+"-"+index, zone, points, fill, depth}];
  })).sort((a,b)=>a.depth-b.depth);
  function point(v:Vec) {
    const p = project(v);
    return p.x.toFixed(1) + " " + p.y.toFixed(1);
  }
  const [ra,rv,la,lv] = shapes.map(shape=>point(shape.center));
  const paths = [
    'M32 104 Q' + point([-106,-60,28]) + ' ' + ra + ' L' + rv + ' Q' + point([4,57,75]) + ' ' + point([2,-45,52]) + ' Q' + point([-5,-110,62]) + ' 245 79',
    'M248 104 Q' + point([108,-52,-40]) + ' ' + la + ' L' + lv + ' Q' + point([0,58,-22]) + ' ' + point([8,-43,-7]) + ' Q' + point([15,-115,-14]) + ' 40 125',
  ];
  // Place a short callout when two chambers are aligned in profile.
  const labels = centers.map((p,i) => {
    const other = centers[(i + 2) % 4];
    const shift = Math.max(0,(48 - Math.abs(p.x-other.x))/2);
    return { x:p.x + (p.x < other.x || (p.x === other.x && i<2) ? -shift : shift), y:p.y };
  });
  return { faces, centers, labels, paths };
}
