"""Unified persistence diagram and vectorization engine.

The mathematical and rendering implementation is retained from the approved
signed VPD notebook. Figures display inline by default; supply output_path
(or output_dir for a family) for transparent file export instead.
"""

from __future__ import annotations
from dataclasses import dataclass, replace
from itertools import product
from pathlib import Path
from typing import Literal, Mapping, Sequence
import warnings
import matplotlib as mpl
import matplotlib.pyplot as plt
import numpy as np
import pyvista as pv
import vtk
from matplotlib.axes import Axes
from matplotlib.colors import to_rgb, to_rgba
from matplotlib.ticker import FormatStrFormatter
from scipy.special import ndtr
from vtk.util.numpy_support import vtk_to_numpy

# 1. Configuration
mpl.rcParams.update({'font.family':'STIXGeneral','mathtext.fontset':'stix','axes.unicode_minus':False})
Diagram = Mapping[str,int]
PositionMap = Mapping[str,tuple[float,float]]
VectorizationKind = Literal['rank','persistence_surface','persistence_image','betti','landscape']
SurfaceKind = Literal['rank','persistence_surface','persistence_image']
CurveKind = Literal['betti','landscape']
FIGURE_DPI=300
DEFAULT_FIGSIZE=(5.6,5.2)
DEFAULT_AXIS_MODE='natural'
AXIS_LABEL_SIZE=12
AXIS_TICK_SIZE=9
AXIS_LABEL_PAD_X=-2
AXIS_LABEL_PAD_Y=-2
AXIS_LABEL_PAD_Z=-4
AXIS_TICK_PAD=0
DISPLAY_HALF_WIDTH=3.25
DEFAULT_ELEVATION=24.0
DEFAULT_AZIMUTH=-58.0
COLOR_POSITIVE='#DC143C'
COLOR_NEGATIVE='#87CEEB'
COLOR_ZERO='#FFFFFF'
CYLINDER_RADIUS=.070
SPHERE_RADIUS=.105
CYLINDER_THETA=36
CYLINDER_LENGTH=36
SPHERE_U=32
SPHERE_V=24
COLOR_AMBIENT='#888888'
COLOR_GRID='#BEBEBE'
AMBIENT_POINT_ALPHA=.68
AMBIENT_LINE_ALPHA=.38
AMBIENT_POINT_SIZE=20.0
AMBIENT_LINE_WIDTH=.75
AMBIENT_NODE_RESOLUTION=40
AMBIENT_LINE_CLEARANCE=.002
AMBIENT_NODE_CLEARANCE=.004
COLOR_PLANE='#A49AB8'
COLOR_PLANE_FRAME='#303030'
PLANE_ALPHA=.18
PLANE_FRAME_ALPHA=.40
PLANE_FRAME_RADIUS=.028
GRADIENT_LOW=COLOR_NEGATIVE
GRADIENT_HIGH=COLOR_POSITIVE
DISTINGUISHED_RADIUS=.042
DISTINGUISHED_CONE_LENGTH=.22
DISTINGUISHED_CONE_RADIUS=.095
TUBE_THETA=28
CONE_THETA=36
CURVE_RADIUS=.040
CURVE_END_INSET=.30
LANDSCAPE_CURVE_N=None
SURFACE_LOW=COLOR_ZERO
SURFACE_HIGH=COLOR_POSITIVE
SURFACE_NEGATIVE=COLOR_NEGATIVE
SURFACE_ALPHA=.85
SURFACE_GRID_N=260
PERSISTENCE_IMAGE_SIGMA=.24
PERSISTENCE_IMAGE_WEIGHT_POWER=.2
PERSISTENCE_IMAGE_RESOLUTION=(20,20)
PERSISTENCE_SURFACE_DIAGONAL_GAP=0.0
SURFACE_CLEARANCE=.012
# For mixed Gaussian vectorizations, both complete sheets have a
# white zero-level background. Split the baseline opacity between
# them, and attenuate the inactive sheet over the opposite-sign peaks.
# These parameters affect only rendering, never mathematical values.
GAUSSIAN_SHEET_FADE_FRACTION=.08
GAUSSIAN_INACTIVE_OPACITY_FRACTION=.15
MINIMUM_RENDERED_WALL_HEIGHT=1e-7
MAXIMUM_DEPTH_PEELS=128
DEPTH_PEEL_OCCLUSION_RATIO=0.0
STRICT_DEPTH_PEELING=True
RENDER_SUPERSAMPLING=2
GEOMETRIC_TOLERANCE=1e-12

@dataclass(frozen=True)
class MetricPairSpec:
    name: str
    point_positions: PositionMap
    distinguished_curve: np.ndarray
    xlim: tuple[float,float]
    ylim: tuple[float,float]
    elev: float=DEFAULT_ELEVATION
    azim: float=DEFAULT_AZIMUTH
    xticks: Sequence[float]|None=None
    yticks: Sequence[float]|None=None
    ambient_points: np.ndarray|None=None
    ambient_lines: tuple[np.ndarray,...]=()
    vectorization_range: tuple[float,float]|None=None
    interval_positions: PositionMap|None=None

@dataclass
class StepCell:
    polygon: np.ndarray
    height: float

@dataclass
class VectorizationData:
    kind: VectorizationKind
    minimum: float=0.0
    maximum: float=0.0
    X: np.ndarray|None=None
    Y: np.ndarray|None=None
    Z: np.ndarray|None=None
    t: np.ndarray|None=None
    values: np.ndarray|None=None
    curves: list[tuple[int,np.ndarray,np.ndarray]]|None=None
    step_cells: list[StepCell]|None=None
    birth_edges: np.ndarray|None=None
    persistence_edges: np.ndarray|None=None
    image: np.ndarray|None=None
    @property
    def magnitude(self):
        return max(abs(self.minimum),abs(self.maximum))

# 2. Arithmetic and validation
def normalize_diagram(diagram):
    result={}
    for point,m in diagram.items():
        if not isinstance(m,(int,np.integer)) or isinstance(m,(bool,np.bool_)):
            raise ValueError('Diagram multiplicities must be integers.')
        key=str(point)
        result[key]=result.get(key,0)+int(m)
    return {p:m for p,m in result.items() if m!=0}

def add_diagrams(*diagrams):
    result={}
    for diagram in diagrams:
        for p,m in normalize_diagram(diagram).items():
            result[p]=result.get(p,0)+m
    return normalize_diagram(result)

def subtract_diagrams(alpha,beta):
    return add_diagrams(alpha,{p:-m for p,m in normalize_diagram(beta).items()})

def _validate_alpha(name,value):
    if not np.isfinite(value) or not 0<=value<=1: raise ValueError(f'{name} must belong to [0, 1].')

def _validate_positive(name,value):
    if not np.isfinite(value) or value<=0: raise ValueError(f'{name} must be finite and positive.')

def _validate_nonnegative(name,value):
    if not np.isfinite(value) or value<0: raise ValueError(f'{name} must be finite and nonnegative.')

def _validate_integer(name,value,minimum=1):
    if not isinstance(value,(int,np.integer)) or isinstance(value,(bool,np.bool_)) or value<minimum:
        raise ValueError(f'{name} must be an integer of at least {minimum}.')

def _validate_landscape_index(k):
    if not isinstance(k,(int,np.integer)) or isinstance(k,(bool,np.bool_)) or k==0:
        raise ValueError('landscape_index must be a nonzero integer.')

def _validate_range(name,limits):
    a,b=map(float,limits)
    if not np.isfinite(a) or not np.isfinite(b) or b<=a: raise ValueError(f'{name} must be finite and strictly increasing.')
    return a,b

def _validate_presentation(axis_mode,vertical_scale,tick_decimals):
    if axis_mode not in ('natural','equal'): raise ValueError("axis_mode must be 'natural' or 'equal'.")
    if vertical_scale is not None:
        _validate_positive('vertical_scale',vertical_scale)
        if axis_mode=='equal': raise ValueError('vertical_scale is only available in natural mode.')
    if tick_decimals is not None: _validate_integer('tick_decimals',tick_decimals,0)

def _validate_diagram_points(diagram,spec):
    for p in diagram:
        if p not in spec.point_positions: raise ValueError(f'No plotting position for {p!r}.')
        xy=np.asarray(spec.point_positions[p],float)
        if xy.shape!=(2,) or not np.all(np.isfinite(xy)): raise ValueError(f'Invalid position for {p!r}.')

# 3. Colors and coordinates
def _rgb(color): return np.asarray(to_rgb(color),float)
def _interpolate_colors(parameters,color_start,color_end):
    t=np.clip(np.asarray(parameters,float),0,1)[...,None]
    a,b=_rgb(color_start),_rgb(color_end)
    return a+t*(b-a)
def _lerp_color(t,color_a,color_b): return tuple(_interpolate_colors(t,color_a,color_b))
def _blend_with_white(base_color,parameters): return _interpolate_colors(parameters,COLOR_ZERO,base_color)
def _height_colors(values,maximum):
    # One common absolute scale for both signs; ordinary diagrams retain their palette.
    z=np.asarray(values,float)
    t=np.abs(z)/maximum if maximum>0 else np.zeros_like(z)
    return np.where((z<0)[...,None],_interpolate_colors(t,SURFACE_LOW,SURFACE_NEGATIVE),_interpolate_colors(t,SURFACE_LOW,SURFACE_HIGH))
def _gaussian_sheet_opacity(values,sign,maximum,alpha):
    """Balanced opacity for complete positive/negative Gaussian sheets.

    At zero, both white sheets together have the original surface opacity.
    Above an opposite-sign peak, the inactive white sheet is less opaque,
    so that it cannot almost completely hide the colored peak underneath.
    The opacity varies continuously with the signed mathematical value.
    """
    z=np.asarray(values,float)
    baseline=1.-np.sqrt(1.-alpha)
    denominator=max(maximum*GAUSSIAN_SHEET_FADE_FRACTION,np.finfo(float).tiny)
    t=np.clip(np.abs(z)/denominator,0.,1.)
    t=t*t*(3.-2.*t)
    target=np.where(sign*z>=0.,alpha,alpha*GAUSSIAN_INACTIVE_OPACITY_FRACTION)
    return baseline+t*(target-baseline)

def _gaussian_sheet_colors(values,sign,maximum,alpha):
    z=np.asarray(values,float)
    part=sign*np.maximum(sign*z,0.)
    return np.concatenate((_height_colors(part,maximum),_gaussian_sheet_opacity(z,sign,maximum,alpha)[...,None]),axis=-1)

def _uint8_colors(colors): return np.ascontiguousarray(np.rint(255*np.clip(colors,0,1)).astype(np.uint8))
def _line_points(p0,p1,n=320): return np.linspace(np.asarray(p0,float),np.asarray(p1,float),n)
def _circle_points(center,radius,n=480):
    theta=np.linspace(0,2*np.pi,n)
    return np.column_stack((center[0]+radius*np.cos(theta),center[1]+radius*np.sin(theta)))
def _normalize_xy_mapping(positions,scale): return {p:tuple(float(x*scale) for x in xy) for p,xy in positions.items()}
def _xyz_at_height(points,height=0.0):
    points=np.asarray(points,float)
    return np.column_stack((points,np.full(len(points),height)))
def _is_diagonal_subset(spec):
    c=np.asarray(spec.distinguished_curve,float)
    return bool(len(c)>=2 and np.allclose(c[:,0],c[:,1],atol=1e-9,rtol=0))
def _finite_extrema(values):
    a=np.asarray(values,float).ravel(); a=a[np.isfinite(a)]
    return (min(0.,float(a.min())),max(0.,float(a.max()))) if len(a) else (0.,0.)
def _max_finite_value(values): return _finite_extrema(values)[1] if values is not None else 0.

# 4. The original four metric-pair scenes
def _window(): return (-DISPLAY_HALF_WIDTH,DISPLAY_HALF_WIDTH)
def _ambient_axes(r): return (np.array([[-r,0],[r,0]],float),np.array([[0,-r],[0,r]],float))
def _make_r2_space():
    return MetricPairSpec(r'$\mathbb{R}^2,\Delta$',{'p':(-2,.5),'q':(-1,1.5),'r':(.5,2),'s':(1.5,2.7)},_line_points((-3,-3),(3,3),360),_window(),_window(),xticks=tuple(range(-3,4)),yticks=tuple(range(-3,4)),ambient_lines=_ambient_axes(3.10),vectorization_range=(-3,3))
def _make_z2_space():
    v=np.arange(-3,4,dtype=float); x,y=np.meshgrid(v,v)
    lines=tuple(np.column_stack((np.full(len(v),a),v)) for a in v)+tuple(np.column_stack((v,np.full(len(v),a))) for a in v)
    return MetricPairSpec(r'$\mathbb{Z}^2,\Delta_{\mathbb{Z}}$',{'p':(-2,0),'q':(-1,1),'r':(0,2),'s':(1,3)},_line_points((-3,-3),(3,3),320),_window(),_window(),xticks=tuple(range(-3,4)),yticks=tuple(range(-3,4)),ambient_points=np.column_stack((x.ravel(),y.ravel())),ambient_lines=lines,vectorization_range=(-3,3))
def _make_circle_space():
    return MetricPairSpec(r'$\mathbb{C},S^1$',{'p':(0,0),'q':(2.05,.45),'r':(-.60,2.10),'s':(-2.05,-.65)},_circle_points((0,0),1.35,480),_window(),_window(),xticks=tuple(range(-3,4)),yticks=tuple(range(-3,4)),ambient_lines=_ambient_axes(3.05),vectorization_range=(-3,3))
def _proper_warp_raw(i,j):
    x,y=float(i),float(j); scale=1+.48*float(np.hypot(x,y))**1.70
    return scale*x,scale*y
def _make_proper_space():
    indices=tuple(range(-3,4)); raw={(i,j):_proper_warp_raw(i,j) for i in indices for j in indices}
    scale=3/float(np.max(np.abs(list(raw.values()))))
    pos={k:tuple(float(a*scale) for a in p) for k,p in raw.items()}
    edges=tuple(np.vstack((p,pos[q])) for (i,j),p in pos.items() for q in ((i+1,j),(i,j+1)) if q in pos)
    points=_normalize_xy_mapping({p:_proper_warp_raw(*ij) for p,ij in {'p':(-2,-1),'q':(-1,1),'r':(1,2),'s':(2,0)}.items()},scale)
    return MetricPairSpec(r'$X_{\mathrm{proper}},\Delta$',points,np.asarray([pos[k,k] for k in indices]),_window(),_window(),ambient_points=np.asarray(list(pos.values())),ambient_lines=edges,vectorization_range=(-3,3))
BUILTIN_SPACES={'r2':_make_r2_space,'z2':_make_z2_space,'circle':_make_circle_space,'proper':_make_proper_space}
def resolve_space(space):
    if isinstance(space,MetricPairSpec): return space
    key=str(space).strip().lower()
    if key not in BUILTIN_SPACES: raise ValueError(f'Unknown space {space!r}. Available: {tuple(BUILTIN_SPACES)}')
    return BUILTIN_SPACES[key]()
def resolve_vectorization_space(space):
    spec=resolve_space(space)
    if isinstance(space,MetricPairSpec): return spec
    key=str(space).strip().lower()
    if key=='circle':
        return replace(spec,point_positions={'p':(-.45,.45),'q':(.45,2.05),'r':(-.60,2.10),'s':(-2.05,-.65)})
    if key=='proper':
        p=dict(spec.point_positions); p['s']=p['s'][::-1]; return replace(spec,point_positions=p)
    return spec

# 5. Signed interval extraction. Diagonal intervals represent zero.
def _extract_signed_intervals(space,diagram):
    spec=resolve_vectorization_space(space); normalized=normalize_diagram(diagram)
    _validate_diagram_points(normalized,spec)
    positions=spec.point_positions if spec.interval_positions is None else spec.interval_positions
    grouped={}
    for label,m in normalized.items():
        if label not in positions: raise ValueError(f'No interval endpoints for {label!r}.')
        b,d=map(float,positions[label])
        if not np.isfinite(b) or not np.isfinite(d) or d<b: raise ValueError(f'Invalid interval ({b}, {d}) for {label!r}; require birth <= death.')
        if b==d: continue
        grouped[b,d]=grouped.get((b,d),0)+m
    items=[(b,d,m) for (b,d),m in grouped.items() if m]
    if sum(abs(m) for b,d,m in items)>np.iinfo(np.int64).max:
        raise OverflowError("Total absolute multiplicity exceeds the signed integer computation range.")
    return spec,np.array([b for b,d,m in items],float),np.array([d for b,d,m in items],float),np.array([m for b,d,m in items],dtype=np.int64)
# Compatibility with old internal name (now accepts signed coefficients).
_extract_positive_intervals=_extract_signed_intervals

# 6. Signed rank and Betti functions
def _rank_value(s,t,births,deaths,multiplicities):
    return np.nan if t<s else float(np.sum(multiplicities[(births<=s)&(t<deaths)]))
def compute_rank_function(space,diagram,s,t):
    _,b,d,m=_extract_signed_intervals(space,diagram)
    S,T=np.broadcast_arrays(np.asarray(s,float),np.asarray(t,float)); v=np.zeros_like(S)
    for a,c,n in zip(b,d,m): v+=float(n)*((a<=S)&(T<c))
    v=np.where(S<=T,v,np.nan)
    return float(v) if v.ndim==0 else v
def _surface_grid(spec,grid_n):
    _validate_integer('grid_n',grid_n,2)
    return np.meshgrid(np.linspace(*spec.xlim,grid_n),np.linspace(*spec.ylim,grid_n))
def compute_rank_surface(space,diagram,grid_n=SURFACE_GRID_N):
    X,Y=_surface_grid(resolve_vectorization_space(space),grid_n)
    return X,Y,compute_rank_function(space,diagram,X,Y)
def compute_betti_values(space,diagram,t): return compute_rank_function(space,diagram,t,t)

def _full_vectorization_range(spec):
    if spec.vectorization_range is not None: return _validate_range('vectorization_range',spec.vectorization_range)
    if _is_diagonal_subset(spec): return float(spec.distinguished_curve[:,0].min()),float(spec.distinguished_curve[:,0].max())
    return _validate_range('vectorization_range',(max(spec.xlim[0],spec.ylim[0]),min(spec.xlim[1],spec.ylim[1])))
def _curve_display_range(spec,births,deaths,inset):
    _validate_nonnegative('curve_inset',inset)
    a,c=_full_vectorization_range(spec); a+=inset; c-=inset
    if len(births): a=min(a,float(births.min())); c=max(c,float(deaths.max()))
    return _validate_range('curve_display_range',(max(a,spec.xlim[0],spec.ylim[0]),min(c,spec.xlim[1],spec.ylim[1])))
def compute_betti_curve(space,diagram,inset=CURVE_END_INSET,t_range=None):
    spec,b,d,m=_extract_signed_intervals(space,diagram)
    a,c=_curve_display_range(spec,b,d,inset) if t_range is None else _validate_range('t_range',t_range)
    def right(t): return float(np.sum(m[(b<=t)&(t<d)]))
    def left(t): return float(np.sum(m[(b<t)&(t<=d)]))
    ts=[a]; zs=[right(a)]
    for t in np.unique(np.r_[b,d]):
        if a<t<c and left(t)!=right(t): ts.extend([t,t]); zs.extend([left(t),right(t)])
    ts.append(c); zs.append(left(c))
    if right(c)!=zs[-1]: ts.append(c); zs.append(right(c))
    return np.asarray(ts,float),np.asarray(zs,float)

# 7. Signed Gaussian surface and integrated image
def _persistence_weights(persistences,weight_power,weight_saturation=None):
    p=np.asarray(persistences,float)
    if weight_saturation is not None:
        _validate_positive('weight_saturation',weight_saturation); return np.clip(p/weight_saturation,0,1)
    _validate_positive('weight_power',weight_power)
    w=np.maximum(p,0)**weight_power
    if not np.all(np.isfinite(w)): raise ValueError('Nonfinite persistence weights.')
    return w
def compute_persistence_surface_values(space,diagram,u,v,sigma=PERSISTENCE_IMAGE_SIGMA,weight_power=PERSISTENCE_IMAGE_WEIGHT_POWER,weight_saturation=None):
    _validate_positive('sigma',sigma)
    _,b,d,m=_extract_signed_intervals(space,diagram); p=d-b
    w=_persistence_weights(p,weight_power,weight_saturation)
    U,V=np.broadcast_arrays(np.asarray(u,float),np.asarray(v,float)); z=np.zeros_like(U)
    for a,c,n,w_i in zip(b,p,m,w): z+=float(n)*w_i/(2*np.pi*sigma**2)*np.exp(-((U-a)**2+(V-c)**2)/(2*sigma**2))
    return float(z) if z.ndim==0 else z
def compute_persistence_surface(space,diagram,grid_n=SURFACE_GRID_N,sigma=PERSISTENCE_IMAGE_SIGMA,weight_power=PERSISTENCE_IMAGE_WEIGHT_POWER,weight_saturation=None):
    X,Y=_surface_grid(resolve_vectorization_space(space),grid_n)
    return X,Y,compute_persistence_surface_values(space,diagram,X,Y-X,sigma,weight_power,weight_saturation)
def compute_persistence_image_surface(*args,**kwargs): return compute_persistence_surface(*args,**kwargs)
def _normal_interval_mass(lower,upper):
    lower,upper=np.asarray(lower,float),np.asarray(upper,float)
    return np.maximum(0,np.where(lower>=0,ndtr(-lower)-ndtr(-upper),ndtr(upper)-ndtr(lower)))
def _resolve_image_resolution(resolution):
    if isinstance(resolution,(int,np.integer)): nx=ny=resolution
    else:
        if len(resolution)!=2: raise ValueError('image_resolution must be an integer or pair.')
        nx,ny=resolution
    _validate_integer('n_birth',nx); _validate_integer('n_persistence',ny)
    return int(nx),int(ny)
def compute_persistence_image(space,diagram,image_resolution=PERSISTENCE_IMAGE_RESOLUTION,sigma=PERSISTENCE_IMAGE_SIGMA,weight_power=PERSISTENCE_IMAGE_WEIGHT_POWER,weight_saturation=None,birth_range=None,persistence_range=None):
    _validate_positive('sigma',sigma); nx,ny=_resolve_image_resolution(image_resolution)
    spec,b,d,m=_extract_signed_intervals(space,diagram); p=d-b; w=_persistence_weights(p,weight_power,weight_saturation)
    B=np.linspace(*_validate_range('birth_range',spec.xlim if birth_range is None else birth_range),nx+1)
    P=np.linspace(*_validate_range('persistence_range',(0,spec.ylim[1]-spec.xlim[0]) if persistence_range is None else persistence_range),ny+1)
    image=np.zeros((ny,nx))
    for a,c,n,w_i in zip(b,p,m,w):
        bm=_normal_interval_mass((B[:-1]-a)/sigma,(B[1:]-a)/sigma)
        pm=_normal_interval_mass((P[:-1]-c)/sigma,(P[1:]-c)/sigma)
        image+=float(n)*w_i*np.outer(pm,bm)
    return B,P,image

# 8. Signed graded rank integration: exact virtual landscapes
# For fixed t, sort tent heights in decreasing order. The signed rank
# is constant between consecutive heights, with value equal to the
# cumulative signed multiplicity. Equal heights give zero-width bands.
def _landscape_bands(t_values,births,deaths,multiplicities):
    t=np.asarray(t_values,float); flat=t.reshape(-1)
    tents=np.maximum(0,np.minimum(flat[None,:]-births[:,None],deaths[:,None]-flat[None,:]))
    order=np.argsort(-tents,axis=0,kind='stable')
    ordered=np.take_along_axis(tents,order,axis=0)
    if not len(births): return ordered,ordered.astype(np.int64)
    widths=ordered-np.vstack((ordered[1:],np.zeros((1,len(flat)))))
    sums=np.cumsum(multiplicities[order],axis=0,dtype=np.int64)
    return widths,sums

def _landscape_values(t_values,births,deaths,multiplicities,landscape_index):
    _validate_landscape_index(landscape_index)
    t=np.asarray(t_values,float); widths,sums=_landscape_bands(t,births,deaths,multiplicities)
    if landscape_index>0: result=np.sum(widths*(sums>=landscape_index),axis=0)
    else: result=-np.sum(widths*(sums<=landscape_index),axis=0)
    return result.reshape(t.shape)
def compute_landscape_values(space,diagram,t,landscape_index=1):
    _,b,d,m=_extract_signed_intervals(space,diagram)
    z=_landscape_values(t,b,d,m,landscape_index)
    return float(z) if z.ndim==0 else z

def _landscape_breakpoints(births,deaths,t_min,t_max):
    mid=births+.5*(deaths-births); candidates=[t_min,t_max]
    for a in (births,mid,deaths): candidates.extend(a[(t_min<a)&(a<t_max)])
    for i,b in enumerate(births):
        for j,d in enumerate(deaths):
            q=b+.5*(d-b)
            if t_min<q<t_max and b<=q<=mid[i] and mid[j]<=q<=d: candidates.append(q)
    return np.unique(np.asarray(candidates,float))
def compute_landscape_curve(space,diagram,n_t=LANDSCAPE_CURVE_N,landscape_index=1,inset=CURVE_END_INSET,t_range=None):
    spec,b,d,m=_extract_signed_intervals(space,diagram); _validate_landscape_index(landscape_index)
    a,c=_curve_display_range(spec,b,d,inset) if t_range is None else _validate_range('t_range',t_range)
    t=_landscape_breakpoints(b,d,a,c)
    if n_t is not None:
        _validate_integer('n_t',n_t,2); t=np.unique(np.r_[t,np.linspace(a,c,n_t)])
    return t,_landscape_values(t,b,d,m,landscape_index)

def _resolve_landscape_indices(index,multiplicities):
    # Default index 1 retains the old API. 'both' selects -1,+1;
    # 'all' selects all potentially nonzero layers, including zero layers.
    if isinstance(index,str):
        if index=='both': return (-1,1)
        if index=='all':
            p=sum(int(m) for m in multiplicities if m>0); n=-sum(int(m) for m in multiplicities if m<0)
            return tuple(range(-n,0))+tuple(range(1,p+1))
        raise ValueError("landscape_index must be nonzero integer, sequence, 'both', or 'all'.")
    if isinstance(index,(int,np.integer)): index=(index,)
    indices=tuple(index)
    for k in indices: _validate_landscape_index(k)
    return tuple(dict.fromkeys(int(k) for k in indices))
def compute_landscape_layers(space,diagram,t,landscape_index='all'):
    _,b,d,m=_extract_signed_intervals(space,diagram); t=np.asarray(t,float)
    indices=_resolve_landscape_indices(landscape_index,m)
    widths,sums=_landscape_bands(t,b,d,m)
    return {k:(np.sum(widths*(sums>=k),axis=0) if k>0 else -np.sum(widths*(sums<=k),axis=0)).reshape(t.shape) for k in indices}

# 9. Exact step cells and clipping
def _clean_polygon(polygon):
    p=np.asarray(polygon,float).reshape(-1,2)
    if not len(p): return p
    result=[p[0]]
    for q in p[1:]:
        if not np.allclose(q,result[-1],atol=GEOMETRIC_TOLERANCE,rtol=0): result.append(q)
    if len(result)>1 and np.allclose(result[0],result[-1],atol=GEOMETRIC_TOLERANCE,rtol=0): result.pop()
    return np.asarray(result,float).reshape(-1,2)
def _polygon_area(p):
    if len(p)<3: return 0.
    x,y=p.T; return .5*abs(float(np.sum(x*np.roll(y,-1)-y*np.roll(x,-1))))
def _clip_polygon_half_plane(polygon,normal,offset):
    p=np.asarray(polygon,float).reshape(-1,2); normal=np.asarray(normal,float)
    if not len(p): return p
    result=[]; a=p[-1]; u=float(a@normal-offset)
    for b in p:
        v=float(b@normal-offset)
        if (u>=0)!=(v>=0): result.append(a+u/(u-v)*(b-a))
        if v>=0: result.append(b)
        a,u=b,v
    return _clean_polygon(result)
def _clip_polygon_to_window(polygon,spec):
    for n,a in (((1,0),spec.xlim[0]),((-1,0),-spec.xlim[1]),((0,1),spec.ylim[0]),((0,-1),-spec.ylim[1])):
        polygon=_clip_polygon_half_plane(polygon,n,a)
        if len(polygon)<3: break
    return polygon
def _build_rank_cells(spec,births,deaths,multiplicities):
    xs=np.unique(np.r_[spec.xlim,births[(spec.xlim[0]<births)&(births<spec.xlim[1])]])
    ys=np.unique(np.r_[spec.ylim,deaths[(spec.ylim[0]<deaths)&(deaths<spec.ylim[1])]])
    cells=[]
    for x0,x1 in zip(xs[:-1],xs[1:]):
        for y0,y1 in zip(ys[:-1],ys[1:]):
            p=_clip_polygon_half_plane([[x0,y0],[x1,y0],[x1,y1],[x0,y1]],[-1,1],0)
            if _polygon_area(p)<=GEOMETRIC_TOLERANCE: continue
            s,t=p.mean(axis=0); z=_rank_value(s,t,births,deaths,multiplicities)
            if np.isfinite(z): cells.append(StepCell(p,z))
    return cells
def _build_persistence_image_cells(spec,birth_edges,persistence_edges,image):
    cells=[]
    for j,(v0,v1) in enumerate(zip(persistence_edges[:-1],persistence_edges[1:])):
        for i,(u0,u1) in enumerate(zip(birth_edges[:-1],birth_edges[1:])):
            p=_clip_polygon_to_window(np.array([[u0,u0+v0],[u1,u1+v0],[u1,u1+v1],[u0,u0+v1]]),spec)
            if _polygon_area(p)>GEOMETRIC_TOLERANCE: cells.append(StepCell(p,float(image[j,i])))
    return cells

def _prepare_vectorization(spec,diagram,vectorization,surface_grid_n,curve_n,sigma,weight_power,weight_saturation,landscape_index,surface_diagonal_gap,image_resolution,image_birth_range,image_persistence_range,curve_inset):
    if vectorization is None: return None
    data=VectorizationData(vectorization)
    if vectorization=='rank':
        _,b,d,m=_extract_signed_intervals(spec,diagram)
        data.step_cells=_build_rank_cells(spec,b,d,m)
        values=[c.height for c in data.step_cells]
    elif vectorization=='persistence_surface':
        _validate_nonnegative('surface_diagonal_gap',surface_diagonal_gap)
        data.X,data.Y,data.Z=compute_persistence_surface(spec,diagram,surface_grid_n,sigma,weight_power,weight_saturation)
        values=data.Z[data.Y-data.X>=surface_diagonal_gap]
        # A conservative bound for interpolated boundary vertices as well.
        if len(values):
            dy=(spec.ylim[1]-spec.ylim[0])/(surface_grid_n-1)
            dx=(spec.xlim[1]-spec.xlim[0])/(surface_grid_n-1)
            values=data.Z[data.Y-data.X>=surface_diagonal_gap-(dx+dy)]
    elif vectorization=='persistence_image':
        data.birth_edges,data.persistence_edges,data.image=compute_persistence_image(spec,diagram,image_resolution,sigma,weight_power,weight_saturation,image_birth_range,image_persistence_range)
        data.step_cells=_build_persistence_image_cells(spec,data.birth_edges,data.persistence_edges,data.image)
        values=[c.height for c in data.step_cells]
    elif vectorization=='betti':
        data.t,data.values=compute_betti_curve(spec,diagram,curve_inset); values=data.values
    elif vectorization=='landscape':
        _,b,d,m=_extract_signed_intervals(spec,diagram)
        indices=_resolve_landscape_indices(landscape_index,m)
        data.curves=[(k,*compute_landscape_curve(spec,diagram,curve_n,k,curve_inset)) for k in indices]
        if len(data.curves)==1: _,data.t,data.values=data.curves[0]
        values=np.concatenate([v for _,_,v in data.curves]) if data.curves else []
    else: raise ValueError(f'Unknown vectorization {vectorization!r}.')
    data.minimum,data.maximum=_finite_extrema(values)
    return data

# 10. Shared axis scaling and typography
def _axis_spans(spec,zlim):
    spans=np.array([np.diff(spec.xlim)[0],np.diff(spec.ylim)[0],np.diff(zlim)[0]],float)
    if not np.all(np.isfinite(spans)) or np.any(spans<=0): raise ValueError('Invalid axis spans.')
    return spans
def _box_aspect(spans,axis_mode,vertical_scale):
    if axis_mode=='equal': return np.ones(3)
    a=spans.copy()
    if vertical_scale is not None: a[2]*=vertical_scale
    return a
def _geometry_factors(spans,aspect):
    units=aspect/spans; return units[0]/units

def _multiplicity_limits(diagram,spec,axis_mode,vertical_scale,vectorization_max=0.,curve_radius=CURVE_RADIUS,has_curve=False,surface_clearance=SURFACE_CLEARANCE,has_surface=False,vectorization_min=0.):
    upper=max(float(max((m for m in diagram.values() if m>0),default=1)),float(vectorization_max))
    lower=min(float(min((m for m in diagram.values() if m<0),default=0)),float(vectorization_min))
    radius=max(SPHERE_RADIUS,curve_radius if has_curve else 0,surface_clearance if has_surface else 0)
    if axis_mode=='equal':
        coeff=1.1*radius/(spec.xlim[1]-spec.xlim[0]); count=2 if lower<0 else 1
        if coeff*count>=1: raise ValueError('Horizontal range is too small for glyph radii.')
        margin=max(.20,coeff*(upper-lower)/(1-coeff*count))
    else: margin=max(.20,1.1*radius/(1 if vertical_scale is None else vertical_scale))
    return (lower-margin if lower<0 else 0.,upper+margin)

def _configure_axis(ax,spec,zlim,axis_mode=DEFAULT_AXIS_MODE,vertical_scale=None,tick_decimals=None,xlabel=r'$\mathrm{Birth}$',ylabel=r'$\mathrm{Death}$',zlabel=r'$\mathrm{Multiplicity}$',xlabelpad=AXIS_LABEL_PAD_X,ylabelpad=AXIS_LABEL_PAD_Y,zlabelpad=AXIS_LABEL_PAD_Z):
    spans=_axis_spans(spec,zlim); aspect=_box_aspect(spans,axis_mode,vertical_scale); factors=_geometry_factors(spans,aspect)
    ax.set_xlim(*spec.xlim); ax.set_ylim(*spec.ylim); ax.set_zlim(*zlim); ax.set_autoscale_on(False)
    ax.set_xlabel(xlabel,fontsize=AXIS_LABEL_SIZE,labelpad=xlabelpad)
    ax.set_ylabel(ylabel,fontsize=AXIS_LABEL_SIZE,labelpad=ylabelpad)
    ax.set_zlabel(zlabel,fontsize=AXIS_LABEL_SIZE,labelpad=zlabelpad); ax.zaxis.set_rotate_label(True)
    ax.set_xticks(spec.xticks if spec.xticks is not None else []); ax.set_yticks(spec.yticks if spec.yticks is not None else [])
    if tick_decimals is not None:
        ax.xaxis.set_major_formatter(FormatStrFormatter(f'%.{tick_decimals}f')); ax.yaxis.set_major_formatter(FormatStrFormatter(f'%.{tick_decimals}f'))
    lo,hi=int(np.ceil(zlim[0])),int(np.floor(zlim[1])); step=max(1,int(np.ceil((hi-lo+1)/12)))
    ticks=np.arange(lo,hi+1,step,dtype=int)
    if lo<=0<=hi and 0 not in ticks: ticks=np.sort(np.r_[ticks,0])
    ax.set_zticks(ticks); ax.set_xlim(*spec.xlim); ax.set_ylim(*spec.ylim); ax.set_zlim(*zlim)
    for axis in ('x','y','z'): ax.tick_params(axis=axis,which='major',labelsize=AXIS_TICK_SIZE,pad=AXIS_TICK_PAD)
    ax.grid(False); ax.view_init(elev=spec.elev,azim=spec.azim); ax.set_box_aspect(tuple(aspect)); ax.set_proj_type('persp',focal_length=1.)
    for axis in (ax.xaxis,ax.yaxis,ax.zaxis): axis.pane.fill=False; axis.pane.set_edgecolor('none')
    ax.patch.set_alpha(0.)
    return factors

# 11. Shared VTK scene and geometric primitives
class PersistenceScene:
    def __init__(self,plotter,ax,factors,dpi,surface_clearance):
        self.plotter=plotter; self.ax=ax; self.factors=np.asarray(factors,float); self.dpi=float(dpi)
        self.surface_clearance=float(surface_clearance); self.has_translucency=False
    def physical(self,points): return np.asarray(points,float)/self.factors
    def data(self,points): return np.asarray(points,float)*self.factors
    def surface_height(self,height,zero_sign=1):
        # The zero sign is a rendering convention, not a mathematical value.
        z=np.asarray(height,float); floor=self.surface_clearance*self.factors[2]
        return np.where(z<0,-np.maximum(-z,floor),np.where(z>0,np.maximum(z,floor),zero_sign*floor))
    def add_mesh(self,mesh,color=None,colors=None,opacity=1.,cell_colors=False,**kwargs):
        if mesh.n_points==0 or opacity<=0: return None
        _validate_alpha('opacity',opacity)
        variable_alpha=colors is not None and np.asarray(colors).ndim==2 and np.asarray(colors).shape[1]==4 and np.any(np.asarray(colors)[:,3]<1.)
        translucent=opacity<1 or variable_alpha
        if translucent: self.has_translucency=True
        options=dict(lighting=False,smooth_shading=False,show_edges=False,show_scalar_bar=False,opacity=float(opacity),reset_camera=False,render=False)
        if colors is not None:
            rgb=_uint8_colors(colors); count=mesh.n_cells if cell_colors else mesh.n_points
            if len(rgb)!=count: raise ValueError('Mesh color count mismatch.')
            (mesh.cell_data if cell_colors else mesh.point_data)['scene_rgb']=rgb
            options.update(scalars='scene_rgb',rgb=True,preference='cell' if cell_colors else 'point')
        else: options['color']=COLOR_ZERO if color is None else color
        options.update(kwargs); actor=self.plotter.add_mesh(mesh,**options)
        if actor is not None:
            prop=actor.GetProperty(); prop.LightingOff(); prop.BackfaceCullingOff(); prop.FrontfaceCullingOff()
            if translucent: actor.ForceTranslucentOn()
        return actor

def _polygon_mesh(points):
    points=np.asarray(points,float); return pv.PolyData(points,faces=np.r_[len(points),np.arange(len(points))].astype(np.int64))
def _polyline_mesh(points,closed=False):
    points=np.asarray(points,float); indices=np.arange(len(points),dtype=np.int64)
    if closed: indices=np.r_[indices,0]
    return pv.PolyData(points,lines=np.r_[len(indices),indices].astype(np.int64))
def _clean_polyline(points,colors=None):
    points=np.asarray(points,float)
    if len(points)<2: return points,colors
    keep=np.r_[True,np.linalg.norm(np.diff(points,axis=0),axis=1)>GEOMETRIC_TOLERANCE]
    return points[keep],None if colors is None else np.asarray(colors)[keep]
def _draw_tube(scene,points,radius,color=None,colors=None,opacity=1.,closed=False,capping=True,n_sides=TUBE_THETA):
    _validate_positive('tube radius',radius)
    p,colors=_clean_polyline(scene.physical(points),colors)
    if len(p)<2: return
    if closed and np.allclose(p[0],p[-1],atol=GEOMETRIC_TOLERANCE,rtol=0):
        p=p[:-1]; colors=None if colors is None else colors[:-1]
    if len(p)<2: return
    line=_polyline_mesh(p,closed)
    if colors is not None: line.point_data['tube_rgb']=np.asarray(colors,float)
    tube=line.tube(radius=float(radius),n_sides=int(n_sides),capping=bool(capping and not closed))
    if tube.n_points:
        scene.add_mesh(tube,color=color,colors=None if colors is None else np.asarray(tube.point_data['tube_rgb'],float),opacity=opacity)
def _draw_sphere(scene,center,radius,color,opacity=1.):
    mesh=pv.Sphere(radius=float(radius),center=tuple(scene.physical(center)),theta_resolution=SPHERE_U,phi_resolution=SPHERE_V)
    scene.add_mesh(mesh,color=color,opacity=opacity)
def _draw_cone(scene,base,tip,radius,color):
    base,tip=scene.physical(base),scene.physical(tip); delta=tip-base; length=float(np.linalg.norm(delta))
    if length<=GEOMETRIC_TOLERANCE: return
    mesh=pv.Cone(center=tuple(.5*(base+tip)),direction=tuple(delta/length),height=length,radius=float(radius),resolution=CONE_THETA,capping=True)
    scene.add_mesh(mesh,color=color)
def _plane_corners(spec):
    x0,x1=spec.xlim; y0,y1=spec.ylim
    return np.array([[x0,y0,0],[x1,y0,0],[x1,y1,0],[x0,y1,0]],float)
def _draw_zero_plane(scene,spec,color=COLOR_PLANE,alpha=PLANE_ALPHA):
    scene.add_mesh(_polygon_mesh(scene.physical(_plane_corners(spec))),color=color,opacity=alpha)
def _draw_plane_frame(scene,spec,color=COLOR_PLANE_FRAME,alpha=PLANE_FRAME_ALPHA,radius=PLANE_FRAME_RADIUS):
    _draw_tube(scene,_plane_corners(spec),radius,color=color,opacity=alpha,closed=True,capping=False)

# 12. Ambient lattice nodes: retain original camera-facing geometry
def _project_data_points(ax,points):
    points=np.asarray(points,float).reshape(-1,3)
    clip=np.column_stack((points,np.ones(len(points))))@np.asarray(ax.get_proj(),float).T
    return ax.transData.transform(clip[:,:2]/clip[:,3,None])
def _camera_outward_direction(scene):
    direction=-np.asarray(scene.ax.get_proj(),float)[3,:3]*scene.factors
    length=np.linalg.norm(direction)
    if length<=GEOMETRIC_TOLERANCE: raise RuntimeError('Could not recover camera direction.')
    return direction/length
def _camera_plane_basis(scene):
    out=_camera_outward_direction(scene); P=np.asarray(scene.ax.get_proj(),float)
    right=P[0,:3]*scene.factors; right-=np.dot(right,out)*out; right/=np.linalg.norm(right)
    up=P[1,:3]*scene.factors; up-=np.dot(up,out)*out; up-=np.dot(up,right)*right; up/=np.linalg.norm(up)
    return right,up
def _build_ambient_node_mesh(scene,points,point_size=AMBIENT_POINT_SIZE):
    points=np.asarray(points,float)
    if not len(points): return pv.PolyData()
    right,up=_camera_plane_basis(scene); out=_camera_outward_direction(scene)
    radius_pixels=.5*np.sqrt(point_size)*scene.ax.figure.dpi/72
    theta=np.linspace(0,2*np.pi,AMBIENT_NODE_RESOLUTION,endpoint=False)
    vertices=[]; faces=[]
    for center_data in _xyz_at_height(points):
        center=scene.physical(center_data)+AMBIENT_NODE_CLEARANCE*out
        projected=_project_data_points(scene.ax,scene.data(np.vstack((center,center+right,center+up))))
        sr,su=np.linalg.norm(projected[1]-projected[0]),np.linalg.norm(projected[2]-projected[0])
        if min(sr,su)<=GEOMETRIC_TOLERANCE: continue
        ring=center+radius_pixels/sr*np.cos(theta)[:,None]*right+radius_pixels/su*np.sin(theta)[:,None]*up
        minimum_z=float(ring[:,2].min())
        if minimum_z<AMBIENT_NODE_CLEARANCE and out[2]>1e-8:
            P=np.asarray(scene.ax.get_proj(),float); depth_scale=np.linalg.norm(P[3,:3]*scene.factors)
            center_depth=float(P[3]@np.r_[scene.data(center),1.]); displacement=(AMBIENT_NODE_CLEARANCE-minimum_z)/out[2]
            if depth_scale>0 and displacement<.1*center_depth/depth_scale: ring+=displacement*out
        first=len(vertices); vertices.extend(ring); faces.extend([len(ring),*range(first,first+len(ring))])
    if not vertices: return pv.PolyData()
    return pv.PolyData(np.asarray(vertices,float),faces=np.asarray(faces,np.int64))
def _draw_ambient(scene,spec,show_ambient_nodes=True,show_ambient_lines=True,ambient_point_size=AMBIENT_POINT_SIZE,ambient_point_alpha=AMBIENT_POINT_ALPHA):
    if show_ambient_lines:
        offset=AMBIENT_LINE_CLEARANCE*scene.factors[2]; width=max(1.,AMBIENT_LINE_WIDTH*scene.dpi/72)
        for line in spec.ambient_lines:
            scene.add_mesh(_polyline_mesh(scene.physical(_xyz_at_height(line,offset))),color=COLOR_GRID,opacity=AMBIENT_LINE_ALPHA,line_width=width)
    if show_ambient_nodes and spec.ambient_points is not None and len(spec.ambient_points):
        scene.add_mesh(_build_ambient_node_mesh(scene,spec.ambient_points,ambient_point_size),color=COLOR_AMBIENT,opacity=ambient_point_alpha)

def _draw_distinguished_subset(scene,spec):
    curve=np.asarray(spec.distinguished_curve,float)
    if len(curve)<2: return
    points=_xyz_at_height(curve); closed=bool(len(points)>2 and np.allclose(points[0],points[-1],atol=1e-9,rtol=0))
    t=np.linspace(0,1,len(points))
    if closed: t=1-np.abs(2*t-1)
    _draw_tube(scene,points,DISTINGUISHED_RADIUS,colors=_interpolate_colors(t,GRADIENT_LOW,GRADIENT_HIGH),closed=closed,capping=not closed)
    if closed: return
    for endpoint,neighbor,color in ((points[0],points[1],GRADIENT_LOW),(points[-1],points[-2],GRADIENT_HIGH)):
        p=scene.physical(endpoint); direction=p-scene.physical(neighbor); length=np.linalg.norm(direction)
        if length>GEOMETRIC_TOLERANCE:
            _draw_cone(scene,endpoint,scene.data(p+DISTINGUISHED_CONE_LENGTH*direction/length),DISTINGUISHED_CONE_RADIUS,color)
def _draw_coefficient(scene,point,multiplicity,spec):
    if not multiplicity: return
    x,y=spec.point_positions[point]; height=float(multiplicity); color=COLOR_POSITIVE if height>0 else COLOR_NEGATIVE
    z=np.linspace(0,height,CYLINDER_LENGTH)
    if abs(height)>1:
        z=np.unique(np.r_[z,np.sign(height)])
        if height<0: z=z[::-1]
    points=np.column_stack((np.full(len(z),x),np.full(len(z),y),z))
    _draw_tube(scene,points,CYLINDER_RADIUS,colors=_blend_with_white(color,np.minimum(np.abs(z),1)),capping=True,n_sides=CYLINDER_THETA)
    _draw_sphere(scene,np.array([x,y,height]),SPHERE_RADIUS,color)
def draw_negative_diagram(scene,diagram,spec):
    for p,m in diagram.items():
        if m<0: _draw_coefficient(scene,p,m,spec)
def draw_positive_diagram(scene,diagram,spec):
    for p,m in diagram.items():
        if m>0: _draw_coefficient(scene,p,m,spec)

# 13. Signed step surface geometry
# A single wall is constructed for each shared edge, even if the
# adjacent cells have opposite signs. Split crossing walls at zero
# to obtain a white zero level instead of interpolating blue to red.
def _edge_key(p0,p1,decimals=10):
    return tuple(sorted((tuple(np.round(p0,decimals)),tuple(np.round(p1,decimals)))))
def _is_diagonal_edge(p0,p1):
    return bool(np.isclose(p0[0],p0[1],atol=1e-9,rtol=0) and np.isclose(p1[0],p1[1],atol=1e-9,rtol=0))
def _is_outer_window_edge(p0,p1,spec):
    return any(np.isclose(p0[i],v,atol=1e-9,rtol=0) and np.isclose(p1[i],v,atol=1e-9,rtol=0) for i,limits in ((0,spec.xlim),(1,spec.ylim)) for v in limits)
def _build_step_surface_mesh(scene,spec,cells,maximum,close_boundary,omit_diagonal_walls,omit_window_walls,include_zero_faces=False,*,sheet_sign=None,sheet_alpha=None):
    vertices=[]; connectivity=[]; vertex_colors=[]; vertex_map={}; edge_map={}
    # With a prescribed sheet sign every zero pixel belongs to that sheet.
    # The ordinary rank mesh and single-sign Gaussian image are unchanged.
    zero_sign=sheet_sign if sheet_sign is not None else (-1 if any(c.height<0 for c in cells) and not any(c.height>0 for c in cells) else 1)
    def part(z): return float(z) if sheet_sign is None else float(sheet_sign*max(sheet_sign*z,0.))
    def render_height(z): return float(scene.surface_height(z,zero_sign))
    def color(h,raw):
        rgb=_height_colors(h,maximum)
        if sheet_sign is None: return rgb
        return np.r_[rgb,_gaussian_sheet_opacity(raw,sheet_sign,maximum,sheet_alpha)]
    def add_vertex(point,c):
        key=(*np.round(point,12),*np.round(c,10))
        if key not in vertex_map:
            vertex_map[key]=len(vertices); vertices.append(point); vertex_colors.append(c)
        return vertex_map[key]
    def append_face(points,colors):
        points=np.asarray(points,float); colors=np.asarray(colors,float)
        if colors.ndim==1: colors=np.broadcast_to(colors,(len(points),len(colors)))
        indices=[add_vertex(p,c) for p,c in zip(points,colors)]
        if len(set(indices))>=3: connectivity.extend([len(indices),*indices])
    for cell in cells:
        p=cell.polygon; raw=float(cell.height); h=part(raw)
        if h!=0 or include_zero_faces:
            append_face(_xyz_at_height(p,render_height(h)),color(h,raw))
        for i,p0 in enumerate(p):
            p1=p[(i+1)%len(p)]
            if np.linalg.norm(p1-p0)>GEOMETRIC_TOLERANCE:
                edge_map.setdefault(_edge_key(p0,p1),[]).append((p0,p1,h,raw))
    for entries in edge_map.values():
        if len(entries)==2: p0,p1,a,raw_a=entries[0]; b,raw_b=entries[1][2:]
        elif len(entries)==1 and close_boundary: p0,p1,a,raw_a=entries[0]; b=raw_b=0.
        else: continue
        if omit_diagonal_walls and _is_diagonal_edge(p0,p1): continue
        if omit_window_walls and _is_outer_window_edge(p0,p1,spec): continue
        if a>b: a,b,raw_a,raw_b=b,a,raw_b,raw_a
        rl,rh=render_height(a),render_height(b)
        if (rh-rl)/scene.factors[2]<=MINIMUM_RENDERED_WALL_HEIGHT: continue
        # Each Gaussian sheet is confined to one side of zero. The
        # original signed rank mesh still splits a crossing wall at zero.
        heights=[(rl,a,raw_a),(rh,b,raw_b)]
        if rl<0<rh: heights.insert(1,(0.,0.,0.))
        for (z0,h0,r0),(z1,h1,r1) in zip(heights[:-1],heights[1:]):
            if (z1-z0)/scene.factors[2]<=MINIMUM_RENDERED_WALL_HEIGHT: continue
            points=np.array([[*p0,z0],[*p1,z0],[*p1,z1],[*p0,z1]])
            c0,c1=color(h0,r0),color(h1,r1)
            append_face(points,np.vstack((c0,c0,c1,c1)))
    if not connectivity: return pv.PolyData(),np.empty((0,4 if sheet_sign is not None else 3))
    return pv.PolyData(scene.physical(np.asarray(vertices,float)),faces=np.asarray(connectivity,np.int64)),np.asarray(vertex_colors,float)
def _draw_rank_surface(scene,spec,data,alpha):
    if not data.step_cells or data.magnitude<=0: return
    mesh,colors=_build_step_surface_mesh(scene,spec,data.step_cells,data.magnitude,False,True,True,False)
    scene.add_mesh(mesh,colors=colors,opacity=alpha)
def _draw_persistence_image(scene,spec,data,alpha):
    if not data.step_cells or data.magnitude<=0 or alpha<=0: return
    cells=data.step_cells
    mixed=any(c.height>0 for c in cells) and any(c.height<0 for c in cells)
    if not mixed:
        mesh,colors=_build_step_surface_mesh(scene,spec,cells,data.magnitude,True,False,True,True)
        scene.add_mesh(mesh,colors=colors,opacity=alpha)
        return
    # Full pixel coverage on BOTH sides. Split the already integrated
    # signed pixel values, not the original diagram's coefficients.
    for sign in (-1,1):
        mesh,colors=_build_step_surface_mesh(scene,spec,cells,data.magnitude,True,False,True,True,sheet_sign=sign,sheet_alpha=alpha)
        scene.add_mesh(mesh,colors=colors,opacity=1.)

# 14. Complete continuous Gaussian sheets. No exposed zero-contour
# boundaries: both sheets have the same complete planar domain.
def _grid_triangles(rows,cols):
    r,c=np.meshgrid(np.arange(rows-1),np.arange(cols-1),indexing='ij')
    a=(r*cols+c).ravel(); b=a+1; c=a+cols; d=c+1
    tri=np.empty((2*len(a),3),np.int64); tri[0::2]=np.column_stack((a,b,d)); tri[1::2]=np.column_stack((a,d,c)); return tri

def _surface_sign_pieces(mesh):
    z=np.asarray(mesh.point_data['mathematical_height'],float)
    has_pos=bool(np.any(z>0)); has_neg=bool(np.any(z<0))
    if has_pos and has_neg:
        # Use VTK's scalar clipping, not an axis-height mask. Every
        # triangle crossing zero is cut at its interpolated zero contour.
        # Generate both sides in one pass for identical boundary positions.
        mesh.set_active_scalars('mathematical_height',preference='point')
        clip=vtk.vtkClipPolyData(); clip.SetInputData(mesh); clip.SetValue(0.)
        clip.SetInsideOut(False); clip.GenerateClippedOutputOn(); clip.Update()
        positive=pv.wrap(clip.GetOutput()).copy(deep=True)
        negative=pv.wrap(clip.GetClippedOutput()).copy(deep=True)
        return [(1,positive),(-1,negative)]
    return [(-1 if has_neg else 1,mesh)]

def _draw_persistence_surface(scene,data,alpha,diagonal_gap):
    if data.X is None or data.Y is None or data.Z is None or data.magnitude<=0 or alpha<=0: return
    X,Y,Z=map(lambda a:np.asarray(a,float),(data.X,data.Y,data.Z))
    tri=_grid_triangles(*X.shape); points=np.column_stack((X.ravel(),Y.ravel(),Z.ravel()))
    tri=tri[np.all(np.all(np.isfinite(points),axis=1)[tri],axis=1)]
    if not len(tri): return
    faces=np.column_stack((np.full(len(tri),3,np.int64),tri)).ravel()
    mesh=pv.PolyData(points,faces=faces); mesh.point_data['mathematical_height']=Z.ravel().copy()
    mesh=mesh.clip(normal=(-1.,1.,0.),origin=(0.,diagonal_gap,0.),invert=False)
    if not mesh.n_points: return
    mesh=mesh.triangulate().clean(point_merging=True,tolerance=1e-12,absolute=True)
    if not mesh.n_cells: return
    h=np.asarray(mesh.point_data['mathematical_height'],float).copy()
    mixed=bool(np.any(h>0) and np.any(h<0))
    if not mixed:
        sign=-1 if np.any(h<0) else 1
        p=np.asarray(mesh.points,float).copy()
        p[:,2]=scene.surface_height(h,zero_sign=sign)
        mesh.points=scene.physical(p)
        scene.add_mesh(mesh,colors=_height_colors(h,data.magnitude),opacity=alpha)
        return
    # Insert the interpolated zero contour, then REJOIN the two parts.
    # This preserves the piecewise-linear sign transition while ensuring
    # that the subsequent positive/negative sheets have no internal cuts.
    append=vtk.vtkAppendPolyData()
    for sign,piece in _surface_sign_pieces(mesh):
        if not piece.n_cells: continue
        piece=piece.triangulate().clean(point_merging=True,tolerance=1e-12,absolute=True)
        if not piece.n_cells: continue
        h_piece=sign*np.maximum(sign*np.asarray(piece.point_data['mathematical_height'],float),0.)
        piece.point_data['mathematical_height']=h_piece
        # Rejoin in the parameter plane, so even tiny signed residuals
        # in interpolated zero-contour scalars cannot split the seam.
        p=np.asarray(piece.points,float).copy(); p[:,2]=0.
        piece.points=p
        append.AddInputData(piece)
    append.Update()
    full=pv.wrap(append.GetOutput()).copy(deep=True).triangulate().clean(point_merging=True,tolerance=1e-12,absolute=True)
    if not full.n_cells: return
    h=np.asarray(full.point_data['mathematical_height'],float).copy()
    # Both sheets cover the ENTIRE clipped birth-death window, including
    # the white tails. Their zero levels sit at +/- rendering clearance.
    # Their colored lobes are the positive/negative parts of the same
    # net signed function; no canceled contributions are resurrected.
    for sign in (-1,1):
        sheet=full.copy(deep=True)
        part=sign*np.maximum(sign*h,0.)
        p=np.asarray(sheet.points,float).copy()
        p[:,2]=scene.surface_height(part,zero_sign=sign)
        sheet.points=scene.physical(p)
        scene.add_mesh(sheet,colors=_gaussian_sheet_colors(h,sign,data.magnitude,alpha),opacity=1.)

# 15. Signed curves, preserving the original parameter gradient
# Negative segments are active just like positive ones. The signed
# landscape can render any selected collection of nonzero indices.
def _nonzero_curve_runs(values,omit_zero_segments):
    if len(values)<2: return []
    if not omit_zero_segments: return [(0,len(values)-1)]
    active=(values[:-1]!=0)|(values[1:]!=0); runs=[]; start=None
    for i,on in enumerate(active):
        if on and start is None: start=i
        elif not on and start is not None: runs.append((start,i)); start=None
    if start is not None: runs.append((start,len(values)-1))
    return runs

def _draw_curve_over_diagonal(scene,spec,t_values,values,radius=CURVE_RADIUS,omit_coincident_zero_segments=True):
    t=np.asarray(t_values,float); z=np.asarray(values,float)
    if len(t)!=len(z): raise ValueError('Curve parameter/value counts differ.')
    if len(t)<2: return
    lo,hi=_full_vectorization_range(spec); colors=_interpolate_colors((t-lo)/(hi-lo),GRADIENT_LOW,GRADIENT_HIGH)
    points=np.column_stack((t,t,z)); omit=omit_coincident_zero_segments and _is_diagonal_subset(spec)
    for a,b in _nonzero_curve_runs(z,omit):
        _draw_tube(scene,points[a:b+1],radius,colors=colors[a:b+1],capping=True)

def _draw_vectorization(scene,spec,data,surface_alpha,surface_diagonal_gap,curve_radius,omit_coincident_zero_segments):
    if data is None: return
    if data.kind=='rank': _draw_rank_surface(scene,spec,data,surface_alpha)
    elif data.kind=='persistence_image': _draw_persistence_image(scene,spec,data,surface_alpha)
    elif data.kind=='persistence_surface': _draw_persistence_surface(scene,data,surface_alpha,surface_diagonal_gap)
    elif data.kind=='betti':
        _draw_curve_over_diagonal(scene,spec,data.t,data.values,curve_radius,omit_coincident_zero_segments)
    elif data.kind=='landscape':
        for _,t,z in data.curves or []:
            _draw_curve_over_diagonal(scene,spec,t,z,curve_radius,omit_coincident_zero_segments)

# 16. Original exact Matplotlib-to-VTK projection

def _vtk_matrix_to_numpy(matrix): return np.array([[matrix.GetElement(i,j) for j in range(4)] for i in range(4)],float)
def _numpy_to_vtk_matrix(matrix):
    result=vtk.vtkMatrix4x4(); result.DeepCopy(np.asarray(matrix,float).ravel()); return result
def _bounds_corners(bounds):
    a=np.asarray(bounds,float).reshape(3,2); return np.asarray(list(product(*a)),float)
def _match_matplotlib_camera(plotter,ax,factors,zlim,spec):
    width,height=ax.figure.canvas.get_width_height()
    P=np.asarray(ax.get_proj(),float)@np.diag([*factors,1.]); A=ax.transData.get_affine().get_matrix(); clip=P.copy()
    clip[0]=2/width*(A[0,0]*P[0]+A[0,1]*P[1]+A[0,2]*P[3])-P[3]
    clip[1]=2/height*(A[1,0]*P[0]+A[1,1]*P[1]+A[1,2]*P[3])-P[3]
    center=np.array([.5*sum(spec.xlim),.5*sum(spec.ylim),.5*sum(zlim)])/factors
    depth=P[3].copy(); scale=float(np.linalg.norm(depth[:3]))
    if scale<=0: raise RuntimeError('Could not recover perspective camera.')
    outward=-depth[:3]/scale; distance=float(depth@np.r_[center,1.])/scale; position=center+distance*outward
    up=P[1,:3].copy(); up-=np.dot(up,outward)*outward; up/=np.linalg.norm(up)
    corners=np.vstack((np.asarray(list(product(spec.xlim,spec.ylim,zlim)),float)/factors,_bounds_corners(plotter.bounds)))
    depths=np.column_stack((corners,np.ones(len(corners))))@depth
    low,high=float(depths.min()),float(depths.max())
    if low<=0: raise RuntimeError('Scene intersects or lies behind the perspective camera.')
    margin=max(.01,.025*(high-low)); near=max(.5*low,low-margin); far=high+margin
    clip[2]=(far+near)/(far-near)*depth; clip[2,3]-=2*far*near/(far-near)
    renderer=plotter.renderer; camera=renderer.GetActiveCamera()
    camera.SetParallelProjection(False); camera.SetPosition(*position); camera.SetFocalPoint(*center); camera.SetViewUp(*up); camera.SetClippingRange(near/scale,far/scale)
    view=_vtk_matrix_to_numpy(camera.GetViewTransformMatrix())
    camera.SetExplicitProjectionTransformMatrix(_numpy_to_vtk_matrix(clip@np.linalg.inv(view))); camera.SetUseExplicitProjectionTransformMatrix(True); renderer.SetActiveCamera(camera)

# 17. Original depth peeling and transparent framebuffer compositing

def _configure_depth_peeling(plotter):
    window=plotter.render_window; renderer=plotter.renderer
    window.SetOffScreenRendering(1); window.SetMultiSamples(0); window.SetAlphaBitPlanes(1); window.SwapBuffersOff()
    renderer.SetUseDepthPeeling(True); renderer.SetMaximumNumberOfPeels(MAXIMUM_DEPTH_PEELS); renderer.SetOcclusionRatio(DEPTH_PEEL_OCCLUSION_RATIO); renderer.GradientBackgroundOff()
    if hasattr(renderer,'SetUseFXAA'): renderer.SetUseFXAA(False)
    if hasattr(renderer,'SetUseSSAO'): renderer.SetUseSSAO(False)
def _capture_vtk_rgb(plotter,background,require_depth_peeling):
    renderer=plotter.renderer; window=plotter.render_window
    renderer.SetBackground(background,background,background); renderer.SetBackgroundAlpha(1.); window.Render()
    if require_depth_peeling and not renderer.GetLastRenderingUsedDepthPeeling():
        message='VTK did not use depth peeling. Correct translucent compositing cannot be guaranteed.'
        if STRICT_DEPTH_PEELING: raise RuntimeError(message)
        warnings.warn(message,RuntimeWarning,stacklevel=2)
    capture=vtk.vtkWindowToImageFilter(); capture.SetInput(window); capture.SetInputBufferTypeToRGB(); capture.ReadFrontBufferOff(); capture.ShouldRerenderOff(); capture.Update()
    image=capture.GetOutput(); width,height,_=image.GetDimensions()
    return np.flipud(vtk_to_numpy(image.GetPointData().GetScalars()).reshape(height,width,3)).copy()
def _reconstruct_transparent_image(black_image,white_image,supersampling=1):
    black=np.asarray(black_image,np.float32)/255.; white=np.asarray(white_image,np.float32)/255.
    if black.shape!=white.shape: raise RuntimeError('Framebuffer capture dimensions differ.')
    alpha=np.clip(1-np.median(white-black,axis=2),0,1)
    premultiplied=np.clip(.5*(black+white-(1-alpha)[...,None]),0,alpha[...,None])
    if supersampling>1:
        h,w=alpha.shape; s=supersampling
        if h%s or w%s: raise RuntimeError('Framebuffer dimensions incompatible with supersampling.')
        premultiplied=premultiplied.reshape(h//s,s,w//s,s,3).mean(axis=(1,3)); alpha=alpha.reshape(h//s,s,w//s,s).mean(axis=(1,3))
    rgb=np.divide(premultiplied,alpha[...,None],out=np.zeros_like(premultiplied),where=alpha[...,None]>1e-8)
    return np.rint(255*np.dstack((np.clip(rgb,0,1),alpha))).astype(np.uint8)
def _render_scene_image(scene,supersampling):
    b=_capture_vtk_rgb(scene.plotter,0.,scene.has_translucency); w=_capture_vtk_rgb(scene.plotter,1.,scene.has_translucency)
    return _reconstruct_transparent_image(b,w,supersampling)
def _attach_scene_image(ax,image):
    fig=ax.figure; previous=getattr(ax,'_persistence_scene_overlay',None)
    if previous is not None and previous in fig.axes: previous.remove()
    overlay=fig.add_axes([0,0,1,1],frameon=False,zorder=10); overlay.set_axis_off(); overlay.set_in_layout(False); overlay.patch.set_visible(False)
    overlay.imshow(image,origin='upper',extent=(0,1,0,1),interpolation='none',aspect='auto'); overlay.set_xlim(0,1); overlay.set_ylim(0,1); ax._persistence_scene_overlay=overlay

# 18. Shared scene construction and rendering interface

def _construct_scene(scene,spec,diagram,vectorization_data,plane_color,plane_frame_color,plane_alpha,plane_frame_alpha,show_plane_frame,show_ambient_nodes,show_ambient_lines,ambient_point_size,ambient_point_alpha,surface_alpha,surface_diagonal_gap,curve_radius,omit_coincident_zero_segments):
    draw_negative_diagram(scene,diagram,spec)
    _draw_zero_plane(scene,spec,plane_color,plane_alpha)
    if show_plane_frame: _draw_plane_frame(scene,spec,plane_frame_color,plane_frame_alpha)
    _draw_ambient(scene,spec,show_ambient_nodes,show_ambient_lines,ambient_point_size,ambient_point_alpha)
    _draw_distinguished_subset(scene,spec)
    draw_positive_diagram(scene,diagram,spec)
    _draw_vectorization(scene,spec,vectorization_data,surface_alpha,surface_diagonal_gap,curve_radius,omit_coincident_zero_segments)

def render_diagram_on_axis(ax: Axes,space: str|MetricPairSpec,diagram: Diagram,vectorization: VectorizationKind|None=None,
    vertical_scale=None,tick_decimals=None,axis_mode=DEFAULT_AXIS_MODE,
    plane_color=COLOR_PLANE,plane_frame_color=COLOR_PLANE_FRAME,plane_alpha=PLANE_ALPHA,plane_frame_alpha=PLANE_FRAME_ALPHA,show_plane_frame=True,
    show_ambient_nodes=True,show_ambient_lines=True,ambient_point_size=AMBIENT_POINT_SIZE,ambient_point_alpha=AMBIENT_POINT_ALPHA,
    surface_alpha=SURFACE_ALPHA,surface_grid_n=SURFACE_GRID_N,surface_clearance=SURFACE_CLEARANCE,
    curve_n=LANDSCAPE_CURVE_N,curve_radius=CURVE_RADIUS,curve_inset=CURVE_END_INSET,
    sigma=PERSISTENCE_IMAGE_SIGMA,weight_power=PERSISTENCE_IMAGE_WEIGHT_POWER,weight_saturation=None,
    landscape_index=1,surface_diagonal_gap=PERSISTENCE_SURFACE_DIAGONAL_GAP,persistence_image_diagonal_gap=None,
    image_resolution=PERSISTENCE_IMAGE_RESOLUTION,image_birth_range=None,image_persistence_range=None,
    omit_coincident_zero_segments=True,xlabel=r'$\mathrm{Birth}$',ylabel=r'$\mathrm{Death}$',zlabel=r'$\mathrm{Multiplicity}$',
    xlabelpad=AXIS_LABEL_PAD_X,ylabelpad=AXIS_LABEL_PAD_Y,zlabelpad=AXIS_LABEL_PAD_Z,supersampling=RENDER_SUPERSAMPLING):
    spec=resolve_space(space) if vectorization is None else resolve_vectorization_space(space)
    normalized=normalize_diagram(diagram)
    _validate_range('xlim',spec.xlim); _validate_range('ylim',spec.ylim); _validate_presentation(axis_mode,vertical_scale,tick_decimals); _validate_diagram_points(normalized,spec)
    for name,value in [('plane_alpha',plane_alpha),('plane_frame_alpha',plane_frame_alpha),('surface_alpha',surface_alpha),('ambient_point_alpha',ambient_point_alpha)]: _validate_alpha(name,value)
    _validate_positive('curve_radius',curve_radius); _validate_positive('ambient_point_size',ambient_point_size); _validate_nonnegative('surface_clearance',surface_clearance); _validate_integer('supersampling',supersampling)
    to_rgba(plane_color); to_rgba(plane_frame_color)
    if persistence_image_diagonal_gap is not None:
        if vectorization=='persistence_surface': surface_diagonal_gap=persistence_image_diagonal_gap
        elif vectorization=='persistence_image': warnings.warn('persistence_image_diagonal_gap is ignored for integrated images.',UserWarning,stacklevel=2)
    data=_prepare_vectorization(spec,normalized,vectorization,surface_grid_n,curve_n,sigma,weight_power,weight_saturation,landscape_index,surface_diagonal_gap,image_resolution,image_birth_range,image_persistence_range,curve_inset)
    # Pins encode the signed coefficient at each plotted point. On a
    # diagonal metric pair, diagonal generators represent the zero element.
    groups={}
    for label,m in normalized.items():
        xy=tuple(map(float,spec.point_positions[label]))
        if _is_diagonal_subset(spec) and xy[0]==xy[1]: continue
        if xy not in groups: groups[xy]=[label,0]
        groups[xy][1]+=m
    normalized={label:m for label,m in groups.values() if m}
    # Both extrema must include the vectorization, not merely the pins.
    zlim=_multiplicity_limits(normalized,spec,axis_mode,vertical_scale,vectorization_max=0. if data is None else data.maximum,vectorization_min=0. if data is None else data.minimum,curve_radius=curve_radius,has_curve=vectorization in ('betti','landscape'),surface_clearance=surface_clearance,has_surface=vectorization in ('rank','persistence_surface','persistence_image'))
    factors=_configure_axis(ax,spec,zlim,axis_mode,vertical_scale,tick_decimals,xlabel,ylabel,zlabel,xlabelpad,ylabelpad,zlabelpad)
    fig=ax.figure; fig.canvas.draw(); width,height=fig.canvas.get_width_height()
    plotter=pv.Plotter(off_screen=True,notebook=False,window_size=(width*supersampling,height*supersampling),lighting='none')
    try:
        _configure_depth_peeling(plotter)
        scene=PersistenceScene(plotter,ax,factors,fig.dpi*supersampling,surface_clearance)
        _construct_scene(scene,spec,normalized,data,plane_color,plane_frame_color,plane_alpha,plane_frame_alpha,show_plane_frame,show_ambient_nodes,show_ambient_lines,ambient_point_size,ambient_point_alpha,surface_alpha,surface_diagonal_gap,curve_radius,omit_coincident_zero_segments)
        _match_matplotlib_camera(plotter,ax,factors,zlim,spec)
        image=_render_scene_image(scene,supersampling)
    finally: plotter.close()
    _attach_scene_image(ax,image)

def render_diagram(
    space: str | MetricPairSpec,
    diagram: Diagram,
    vectorization: VectorizationKind | None = None,
    figsize=DEFAULT_FIGSIZE,
    title=None,
    dpi=FIGURE_DPI,
    *,
    output_path: str | Path | None = None,
    show: bool | None = None,
    **kwargs,
):
    """Render inline, or export the identical figure when output_path is set."""
    _validate_integer('dpi', dpi)
    if show is None:
        show = output_path is None
    fig = plt.figure(figsize=figsize, dpi=dpi)
    fig.patch.set_alpha(0.)
    try:
        ax = fig.add_subplot(111, projection='3d')
        fig.subplots_adjust(left=0, right=1, bottom=0, top=1)
        if title is not None:
            ax.set_title(title, fontsize=16, pad=0, y=.92)
        render_diagram_on_axis(ax, space, diagram, vectorization, **kwargs)
        if output_path is not None:
            path = Path(output_path)
            path.parent.mkdir(parents=True, exist_ok=True)
            fig.savefig(path, dpi=dpi, transparent=True, bbox_inches=None,
                        pad_inches=0.0, facecolor='none', edgecolor='none')
        if show:
            plt.show()
    finally:
        plt.close(fig)


def render_vectorization_figure(space, diagram, surface_kind=None, curve_kind=None, **kwargs):
    if surface_kind is not None and curve_kind is not None:
        raise ValueError('Specify at most one vectorization.')
    if surface_kind not in (None, 'rank', 'persistence_surface', 'persistence_image'):
        raise ValueError('Unknown surface kind.')
    if curve_kind not in (None, 'betti', 'landscape'):
        raise ValueError('Unknown curve kind.')
    render_diagram(space, diagram, vectorization=surface_kind if surface_kind is not None else curve_kind, **kwargs)


def render_rank_function(space, diagram, **kwargs):
    render_diagram(space, diagram, vectorization='rank', **kwargs)


def render_persistence_surface(space, diagram, **kwargs):
    render_diagram(space, diagram, vectorization='persistence_surface', **kwargs)


def render_persistence_image(space, diagram, **kwargs):
    render_diagram(space, diagram, vectorization='persistence_image', **kwargs)


def render_betti_curve(space, diagram, **kwargs):
    render_diagram(space, diagram, vectorization='betti', **kwargs)


def render_persistence_landscape(space, diagram, landscape_index=1, **kwargs):
    render_diagram(space, diagram, vectorization='landscape', landscape_index=landscape_index, **kwargs)


def _slugify(text):
    slug = ''.join(c if c.isalnum() else '_' if c in ' -_' else '' for c in text.lower()).strip('_')
    while '__' in slug:
        slug = slug.replace('__', '_')
    return slug or 'figure'


def render_separate_family(space, alpha, beta, show_titles=None, *, output_dir=None, stem=None, **kwargs):
    """Render alpha, beta and alpha-beta; optionally export three PNG files."""
    if 'output_path' in kwargs:
        raise ValueError('Use output_dir rather than output_path for a family.')
    if show_titles is None:
        show_titles = output_dir is None
    spec = resolve_space(space) if kwargs.get('vectorization') is None else resolve_vectorization_space(space)
    base = stem if stem is not None else _slugify(spec.name)
    for diagram, title, suffix in (
        (alpha, r'$\alpha$', 'alpha'),
        (beta, r'$\beta$', 'beta'),
        (subtract_diagrams(alpha, beta), r'$\alpha-\beta$', 'alpha_minus_beta'),
    ):
        path = None if output_dir is None else Path(output_dir) / f'{base}_{suffix}.png'
        render_diagram(spec, diagram, title=title if show_titles else None, output_path=path, **kwargs)

# 19. Mathematical and geometry regression tests

def run_mathematical_tests(verbose=True):
    spec=replace(resolve_space('r2'),point_positions={'a':(0.,2.),'b':(1.,3.),'c':(0.,6.),'d':(2.,4.),'e':(0.,2.),'diag':(1.,1.)},xlim=(-7.,7.),ylim=(-7.,7.),vectorization_range=(-7.,7.))
    a={'a':2}; b={'b':1}; signed=subtract_diagrams(a,b)
    assert add_diagrams({'a':2,'b':1},{'a':-1,'b':-1})=={'a':1}
    assert subtract_diagrams(a,a)=={}
    t=np.linspace(-1,7,1001); S,T=np.meshgrid(t[::20],t[::20]); U,V=S,T-S
    functions=(
        lambda d:compute_rank_function(spec,d,S,T),
        lambda d:compute_betti_values(spec,d,t),
        lambda d:compute_persistence_surface_values(spec,d,U,V),
        lambda d:compute_persistence_image(spec,d,image_resolution=(40,40))[2],
    )
    for f in functions:
        np.testing.assert_allclose(f(signed),f(a)-f(b),atol=1e-12,rtol=1e-12,equal_nan=True)
        np.testing.assert_allclose(f({'a':-2}),-f(a),atol=1e-12,rtol=1e-12,equal_nan=True)
        np.testing.assert_allclose(f({'a':2,'e':-2,'diag':3}),f({}),atol=1e-12,equal_nan=True)
    assert compute_rank_function(spec,{'a':1},0,1)==1
    assert compute_rank_function(spec,{'a':1},0,2)==0
    assert np.isnan(compute_rank_function(spec,{'a':1},1,0))
    np.testing.assert_allclose(compute_rank_function(spec,signed,t,t),compute_betti_values(spec,signed,t))
    np.testing.assert_allclose(compute_betti_values(spec,{'a':2,'b':1},[-.5,0,.5,1,1.5,2,2.5,3]),[0,2,2,3,3,1,1,0])
    assert compute_betti_values(spec,{'b':-2},1.5)==-2
    # Signed Gaussian peak, exact image mass, pixel refinement.
    sigma=.24; power=.2; peak=2**power/(2*np.pi*sigma**2)
    assert np.isclose(compute_persistence_surface_values(spec,{'a':-1},0,2),-peak)
    assert np.isclose(compute_persistence_surface_values(spec,{'a':1},.3,1.5),peak*np.exp(-(.3**2+(.5)**2)/(2*sigma**2)))
    for n in (40,80):
        _,_,im=compute_persistence_image(spec,{'a':-1},n,birth_range=(-5,5),persistence_range=(-3,7))
        assert im.shape==(n,n) and np.all(im<=0)
        np.testing.assert_allclose(im.sum(),-2**power,atol=1e-12,rtol=1e-12)
    # The exact signed grading integral, not a difference of landscapes
    # and not a supremum of the signed superlevel set.
    nested={'c':1,'d':-1}
    assert compute_landscape_values(spec,nested,3.,1)==2.
    assert compute_landscape_values(spec,nested,3.,-1)==0.
    assert compute_landscape_values(spec,{'c':-1,'d':1},3.,-1)==-2.
    assert compute_landscape_values(spec,{'a':2},1.,1)==1.
    assert compute_landscape_values(spec,{'a':2},1.,2)==1.
    assert compute_landscape_values(spec,{'a':2},1.,3)==0.
    assert compute_landscape_values(spec,{'a':-2},1.,-2)==-1.
    assert compute_landscape_values(spec,{'a':2,'e':-2},1.,1)==0.
    assert compute_landscape_values(spec,{},1.,-1)==0.
    try: compute_landscape_values(spec,signed,1.,0)
    except ValueError: pass
    else: raise AssertionError('Index zero must be rejected.')
    # Test the exact integral against independent signed rank evaluations
    # at the midpoint of every band between consecutive tent heights.
    rng=np.random.default_rng(20261124)
    random_positions={f'i{i}':(float(x),float(x+y)) for i,(x,y) in enumerate(zip(rng.uniform(-3,2,8),rng.uniform(.1,3,8)))}
    random_spec=replace(spec,point_positions=random_positions)
    for trial in range(12):
        diagram={p:int(m) for p,m in zip(random_positions,rng.integers(-3,4,8))}
        _,births,deaths,multiplicities=_extract_signed_intervals(random_spec,diagram)
        # All layers sum to the signed tent sum; negation reverses the layers.
        layers=compute_landscape_layers(random_spec,diagram,t)
        tent=np.maximum(0,np.minimum(t[None,:]-births[:,None],deaths[:,None]-t[None,:]))
        total=np.sum(multiplicities[:,None]*tent,axis=0)
        np.testing.assert_allclose(sum(layers.values(),np.zeros_like(t)),total,atol=1e-12)
        neg={p:-m for p,m in diagram.items()}
        for k,z in layers.items():
            np.testing.assert_allclose(z,-compute_landscape_values(random_spec,neg,t,-k),atol=1e-12)
            ts,zs=compute_landscape_curve(random_spec,diagram,landscape_index=k,t_range=(-1,7))
            np.testing.assert_allclose(np.interp(t,ts,zs),z,atol=1e-12)
        for q in rng.uniform(-3,5,5):
            heights=np.unique(np.r_[0,np.maximum(0,np.minimum(q-births,deaths-q))])
            lo,hi=heights[:-1],heights[1:]; h=(lo+hi)/2
            rank=compute_rank_function(random_spec,diagram,q-h,q+h)
            for k in (-3,-2,-1,1,2,3):
                expected=np.sum((hi-lo)*(rank>=k)) if k>0 else -np.sum((hi-lo)*(rank<=k))
                np.testing.assert_allclose(compute_landscape_values(random_spec,diagram,q,k),expected,atol=1e-12)
        # Positive specialization: compare every layer with the classical
        # order statistic on explicitly repeated tent functions.
        positive={p:abs(m) for p,m in diagram.items()}
        _,bb,dd,mm=_extract_signed_intervals(random_spec,positive)
        tt=np.maximum(0,np.minimum(t[None,:]-bb[:,None],dd[:,None]-t[None,:]))
        ordered=np.sort(np.repeat(tt,mm,axis=0),axis=0)[::-1]
        for k,z in enumerate(ordered,1): np.testing.assert_allclose(compute_landscape_values(random_spec,positive,t,k),z,atol=1e-12)
    # Regression checks for built-in domains and signed display ranges.
    example={'p':2,'q':-2,'r':1,'s':-1}
    for key in BUILTIN_SPACES:
        sp,births,deaths,multiplicities=_extract_signed_intervals(key,example)
        assert np.all(deaths>births)
        assert compute_rank_surface(key,example,10)[2].shape==(10,10)
        assert compute_persistence_surface(key,example,10)[2].shape==(10,10)
        for kind in ('rank','persistence_surface','persistence_image','betti','landscape'):
            data=_prepare_vectorization(sp,example,kind,40,None,.24,.2,None,'both',0.,(20,20),None,None,.30)
            assert data.minimum<=0<=data.maximum
            bounds=_multiplicity_limits(example,sp,'natural',None,vectorization_min=data.minimum,vectorization_max=data.maximum)
            assert bounds[0]<data.minimum and bounds[1]>data.maximum
        if key in ('z2','proper'):
            assert sp.ambient_points.shape==(49,2)
            assert len(np.unique(sp.ambient_points,axis=0))==49
        ordinary={'p':2,'q':1,'r':1,'s':1}
        _,bb,dd,_=_extract_signed_intervals(sp,ordinary)
        _,zz=compute_landscape_curve(sp,ordinary)
        assert np.isclose(zz.max(),.5*np.max(dd-bb))
    # Clearance and signed coloring do not modify the numerical values.
    scene=PersistenceScene(None,None,np.array([1.,1.,2.]),300,.012)
    np.testing.assert_allclose(scene.surface_height([-2.,-.001,0.,.001,2.]),[-2.,-.024,.024,.024,2.])
    np.testing.assert_allclose(_height_colors([-1,0,1],1),[_rgb(COLOR_NEGATIVE),_rgb(COLOR_ZERO),_rgb(COLOR_POSITIVE)])
    # Mixed Gaussian sheets: shared white baseline, symmetric alpha,
    # and correct signed colors. No changes to the mathematical arrays.
    for a in (0.,.3,.85,1.):
        baseline=_gaussian_sheet_opacity(0.,1,1.,a)
        assert np.isclose(1.-(1.-baseline)**2,a)
        h=np.linspace(-1.,1.,101)
        pos=_gaussian_sheet_colors(h,1,1.,a)
        neg=_gaussian_sheet_colors(h,-1,1.,a)
        np.testing.assert_allclose(pos[:,-1],neg[::-1,-1])
        np.testing.assert_allclose(pos[h<=0,:3],1.)
        np.testing.assert_allclose(neg[h>=0,:3],1.)
        assert np.all((pos[:,-1]>=0.) & (pos[:,-1]<=1.))
    assert _nonzero_curve_runs(np.array([0,0,-1,-1,0,0]),True)==[(1,4)]
    if verbose: print('All mathematical and non-rendering regression tests passed.')


if __name__ == "__main__":
    run_mathematical_tests()
