
# src/simplicial_complexes.py

from __future__ import annotations

from collections.abc import Hashable, Mapping, Sequence
from itertools import combinations
from pathlib import Path
from typing import TypeAlias

import numpy as np
import pyvista as pv

from virtual_persistence_diagrams import (
    FIGURE_DPI,
    GRADIENT_HIGH,
    GRADIENT_LOW,
    _lerp_color,
)


Vertex: TypeAlias = Hashable
Edge: TypeAlias = tuple[Vertex, Vertex]
Triangle: TypeAlias = tuple[Vertex, Vertex, Vertex]
Tetrahedron: TypeAlias = tuple[
    Vertex, Vertex, Vertex, Vertex
]

PositionMap: TypeAlias = Mapping[
    Vertex, tuple[float, float, float]
]
BirthMap: TypeAlias = Mapping[Vertex, float]

EdgeSpec: TypeAlias = tuple[Vertex, Vertex, float]
TriangleSpec: TypeAlias = tuple[
    Vertex, Vertex, Vertex, float
]
TetrahedronSpec: TypeAlias = tuple[
    Vertex, Vertex, Vertex, Vertex, float
]


COLOR_NODE = "#333333"
COLOR_EDGE = "#888888"
COLOR_AMBIENT = "#888888"

COLOR_LOW = GRADIENT_LOW
COLOR_HIGH = GRADIENT_HIGH

NODE_RADIUS = 0.095
EDGE_RADIUS = 0.026
HIGHLIGHT_EDGE_RADIUS = 0.036

NODE_ALPHA = 0.78
EDGE_ALPHA = 0.58
TRIANGLE_ALPHA = 0.20
TETRAHEDRON_ALPHA = 0.10

DEFAULT_ELEV = 24.0
DEFAULT_AZIM = -58.0

DEFAULT_FIGSIZE = (5.8, 5.4)
DEFAULT_CAMERA_MARGIN = 0.16

TUBE_THETA = 32
TUBE_LENGTH = 3
SPHERE_U = 36
SPHERE_V = 28

GEOMETRY_RELATIVE_TOLERANCE = 1e-10

DEFAULT_IMAGE_SCALE = 1

DEPTH_PEELING_LAYERS = 32
DEPTH_PEELING_OCCLUSION_RATIO = 0.0
REQUIRE_DEPTH_PEELING = True

PARALLEL_PROJECTION = True

LIGHT_AMBIENT = 0.58
LIGHT_DIFFUSE = 0.42

FACE_LIGHT_AMBIENT = 0.72
FACE_LIGHT_DIFFUSE = 0.28

LIGHT_SPECULAR = 0.0
LIGHT_SPECULAR_POWER = 18.0


def _canonical_simplex(
    simplex: Sequence[Vertex],
) -> frozenset[Vertex]:
    vertices = tuple(simplex)

    if not vertices:
        raise ValueError(
            "A simplex must contain at least one vertex."
        )

    if len(set(vertices)) != len(vertices):
        raise ValueError(
            f"Simplex {vertices!r} contains repeated vertices."
        )

    return frozenset(vertices)


def _validate_positions(
    positions: PositionMap,
) -> dict[Vertex, np.ndarray]:
    if not positions:
        raise ValueError(
            "A simplicial complex requires at least one vertex."
        )

    normalized: dict[Vertex, np.ndarray] = {}

    for vertex, position in positions.items():
        coordinates = np.asarray(position, dtype=float)

        if coordinates.shape != (3,):
            raise ValueError(
                f"Vertex {vertex!r} requires three coordinates."
            )

        if not np.all(np.isfinite(coordinates)):
            raise ValueError(
                f"Vertex {vertex!r} has nonfinite coordinates."
            )

        normalized[vertex] = coordinates

    return normalized


def _validate_simplex_vertices(
    simplex: Sequence[Vertex],
    positions: Mapping[Vertex, np.ndarray],
) -> None:
    missing = [
        vertex
        for vertex in simplex
        if vertex not in positions
    ]

    if missing:
        raise ValueError(
            f"Simplex {tuple(simplex)!r} references "
            f"unknown vertices {missing!r}."
        )


def _validate_birth(
    birth: float,
) -> float:
    value = float(birth)

    if not np.isfinite(value):
        raise ValueError(
            "Filtration birth times must be finite."
        )

    return value


def _normalize_filtration_simplices(
    simplices: Sequence[tuple],
    dimension: int,
    positions: Mapping[Vertex, np.ndarray],
) -> dict[frozenset[Vertex], float]:
    normalized: dict[frozenset[Vertex], float] = {}
    expected_length = dimension + 2

    for entry in simplices:
        if len(entry) != expected_length:
            raise ValueError(
                f"A {dimension}-simplex entry requires "
                f"{dimension + 1} vertices and one birth time."
            )

        vertices = tuple(entry[:-1])
        birth = _validate_birth(entry[-1])

        _validate_simplex_vertices(vertices, positions)

        key = _canonical_simplex(vertices)

        if len(key) != dimension + 1:
            raise ValueError(
                f"Invalid {dimension}-simplex {vertices!r}."
            )

        if key in normalized:
            raise ValueError(
                f"Repeated {dimension}-simplex {vertices!r}."
            )

        normalized[key] = birth

    return normalized


def _normalize_vertex_births(
    positions: Mapping[Vertex, np.ndarray],
    vertex_births: BirthMap | None,
    edge_births: Mapping[frozenset[Vertex], float],
    triangle_births: Mapping[frozenset[Vertex], float],
    tetrahedron_births: Mapping[frozenset[Vertex], float],
) -> dict[Vertex, float]:
    if vertex_births is not None:
        unknown = set(vertex_births) - set(positions)

        if unknown:
            raise ValueError(
                "Vertex birth times reference "
                f"unknown vertices {unknown!r}."
            )

    normalized: dict[Vertex, float] = {}

    families = (
        edge_births,
        triangle_births,
        tetrahedron_births,
    )

    for vertex in positions:
        if vertex_births is not None and vertex in vertex_births:
            normalized[vertex] = _validate_birth(
                vertex_births[vertex]
            )
            continue

        incident_births = [
            birth
            for family in families
            for simplex, birth in family.items()
            if vertex in simplex
        ]

        normalized[vertex] = (
            min(incident_births)
            if incident_births
            else 0.0
        )

    return normalized


def _validate_filtration(
    vertex_births: Mapping[Vertex, float],
    edge_births: Mapping[frozenset[Vertex], float],
    triangle_births: Mapping[frozenset[Vertex], float],
    tetrahedron_births: Mapping[frozenset[Vertex], float],
) -> None:
    tolerance = 1e-12

    for edge, birth in edge_births.items():
        for vertex in edge:
            if vertex_births[vertex] > birth + tolerance:
                raise ValueError(
                    f"Vertex {vertex!r} appears after "
                    f"an incident edge {edge!r}."
                )

    for triangle, birth in triangle_births.items():
        for edge in combinations(triangle, 2):
            key = frozenset(edge)

            if key not in edge_births:
                raise ValueError(
                    f"Triangle {triangle!r} is missing "
                    f"the edge {key!r}."
                )

            if edge_births[key] > birth + tolerance:
                raise ValueError(
                    f"An edge of triangle {triangle!r} "
                    "appears after the triangle."
                )

    for tetrahedron, birth in tetrahedron_births.items():
        for triangle in combinations(tetrahedron, 3):
            key = frozenset(triangle)

            if key not in triangle_births:
                raise ValueError(
                    f"Tetrahedron {tetrahedron!r} "
                    f"is missing the triangle {key!r}."
                )

            if triangle_births[key] > birth + tolerance:
                raise ValueError(
                    f"A face of tetrahedron {tetrahedron!r} "
                    "appears after the tetrahedron."
                )


def _birth_color(
    birth: float,
    birth_min: float,
    birth_max: float,
) -> tuple[float, float, float]:
    span = birth_max - birth_min

    parameter = (
        0.0
        if span <= 0.0
        else (float(birth) - float(birth_min)) / span
    )

    parameter = float(np.clip(parameter, 0.0, 1.0))

    return tuple(
        float(value)
        for value in _lerp_color(
            parameter,
            COLOR_LOW,
            COLOR_HIGH,
        )
    )


def _rgb_color(
    color: str | Sequence[float],
) -> tuple[float, float, float]:
    if isinstance(color, str):
        value = color.lstrip("#")

        if len(value) != 6:
            raise ValueError(
                "Colors must use six-digit hexadecimal notation."
            )

        return tuple(
            int(value[index:index + 2], 16) / 255.0
            for index in (0, 2, 4)
        )

    values = np.asarray(color, dtype=float)

    if values.shape not in ((3,), (4,)):
        raise ValueError(
            "A color requires three or four components."
        )

    if (
        not np.all(np.isfinite(values))
        or np.any(values[:3] < 0.0)
        or np.any(values[:3] > 1.0)
    ):
        raise ValueError(
            "RGB components must be finite "
            "and lie between zero and one."
        )

    return tuple(float(value) for value in values[:3])


def _rgb_bytes(
    color: str | Sequence[float],
) -> np.ndarray:
    return np.rint(
        255.0 * np.asarray(_rgb_color(color))
    ).astype(np.uint8)


def _validate_opacity(alpha: float) -> float:
    value = float(alpha)

    if not np.isfinite(value) or not 0.0 <= value <= 1.0:
        raise ValueError(
            "Opacity must lie between zero and one."
        )

    return value


def _geometric_scale(
    vertices: np.ndarray,
) -> float:
    vertices = np.asarray(vertices, dtype=float)

    return max(
        (
            float(
                np.linalg.norm(
                    vertices[j] - vertices[i]
                )
            )
            for i, j in combinations(
                range(len(vertices)), 2
            )
        ),
        default=0.0,
    )


def _is_nondegenerate_triangle(
    vertices: np.ndarray,
    tolerance: float = GEOMETRY_RELATIVE_TOLERANCE,
) -> bool:
    vertices = np.asarray(vertices, dtype=float)

    if vertices.shape != (3, 3):
        raise ValueError(
            "A triangle requires three "
            "three-dimensional vertices."
        )

    if not np.all(np.isfinite(vertices)):
        raise ValueError(
            "Triangle coordinates must be finite."
        )

    scale = _geometric_scale(vertices)

    if scale <= 0.0:
        return False

    normal = np.cross(
        vertices[1] - vertices[0],
        vertices[2] - vertices[0],
    )

    return (
        float(np.linalg.norm(normal))
        > tolerance * scale**2
    )


def _is_nondegenerate_tetrahedron(
    vertices: np.ndarray,
    tolerance: float = GEOMETRY_RELATIVE_TOLERANCE,
) -> bool:
    vertices = np.asarray(vertices, dtype=float)

    if vertices.shape != (4, 3):
        raise ValueError(
            "A tetrahedron requires four "
            "three-dimensional vertices."
        )

    if not np.all(np.isfinite(vertices)):
        raise ValueError(
            "Tetrahedron coordinates must be finite."
        )

    scale = _geometric_scale(vertices)

    if scale <= 0.0:
        return False

    matrix = np.column_stack(
        [
            vertices[1] - vertices[0],
            vertices[2] - vertices[0],
            vertices[3] - vertices[0],
        ]
    )

    volume_measure = abs(float(np.linalg.det(matrix)))

    return volume_measure > tolerance * scale**3


def _simplex_coordinates(
    simplex: frozenset[Vertex],
    positions: Mapping[Vertex, np.ndarray],
) -> np.ndarray:
    return np.asarray(
        [positions[vertex] for vertex in simplex],
        dtype=float,
    )


def _triangle_mesh(
    vertices: np.ndarray,
) -> pv.PolyData | None:
    vertices = np.asarray(vertices, dtype=float)

    if not _is_nondegenerate_triangle(vertices):
        return None

    return pv.PolyData(
        vertices,
        np.array([3, 0, 1, 2], dtype=np.int64),
    )


def _sphere_mesh(
    position: np.ndarray,
    radius: float = NODE_RADIUS,
) -> pv.PolyData:
    if radius <= 0.0:
        raise ValueError(
            "Vertex radius must be positive."
        )

    return pv.Sphere(
        radius=float(radius),
        center=tuple(np.asarray(position, dtype=float)),
        theta_resolution=SPHERE_U,
        phi_resolution=SPHERE_V,
    )


def _edge_mesh(
    start: np.ndarray,
    end: np.ndarray,
    radius: float = EDGE_RADIUS,
) -> pv.PolyData:
    start = np.asarray(start, dtype=float)
    end = np.asarray(end, dtype=float)

    direction = end - start
    length = float(np.linalg.norm(direction))

    if length <= 1e-12:
        raise ValueError(
            "An edge requires distinct geometric endpoints."
        )

    if radius <= 0.0:
        raise ValueError(
            "Edge radius must be positive."
        )

    return pv.Cylinder(
        center=tuple(0.5 * (start + end)),
        direction=tuple(direction / length),
        radius=float(radius),
        height=length,
        resolution=TUBE_THETA,
        capping=True,
    )


class _MeshBatch:
    def __init__(self) -> None:
        self.meshes: list[pv.PolyData] = []
        self.actor = None
        self.cell_count = 0

    def add(
        self,
        mesh: pv.PolyData | None,
        color: str | Sequence[float],
    ) -> None:
        if mesh is None or mesh.n_cells == 0:
            return

        if mesh.n_points == 0:
            raise RuntimeError(
                "A nonempty mesh has no vertices."
            )

        points = np.asarray(mesh.points)

        if (
            points.ndim != 2
            or points.shape[1] != 3
            or not np.all(np.isfinite(points))
        ):
            raise RuntimeError(
                "A mesh contains invalid 3D coordinates."
            )

        colored = mesh.copy(deep=True)

        rgb = _rgb_bytes(color)

        colored.cell_data["rgb"] = np.tile(
            rgb,
            (colored.n_cells, 1),
        )

        self.meshes.append(colored)
        self.cell_count += int(colored.n_cells)

    def combined(self) -> pv.PolyData | None:
        if not self.meshes:
            return None

        if len(self.meshes) == 1:
            result = self.meshes[0]
        else:
            result = self.meshes[0].append_polydata(
                *self.meshes[1:]
            )

        rgb = np.asarray(
            result.cell_data["rgb"]
        )

        if (
            result.n_points == 0
            or result.n_cells != self.cell_count
            or rgb.shape != (result.n_cells, 3)
            or rgb.dtype != np.uint8
            or not np.all(np.isfinite(result.points))
        ):
            raise RuntimeError(
                "Mesh batching corrupted the geometry "
                "or its RGB color data."
            )

        return result

    def draw(
        self,
        plotter: pv.Plotter,
        opacity: float,
        ambient: float = LIGHT_AMBIENT,
        diffuse: float = LIGHT_DIFFUSE,
        smooth_shading: bool = True,
    ) -> int:
        mesh = self.combined()

        if mesh is None:
            return 0

        # Pass the RGB values explicitly as cell scalars.
        # This prevents active point data from overriding
        # the intended filtration colors.
        rgb = np.asarray(
            mesh.cell_data["rgb"]
        )

        self.actor = plotter.add_mesh(
            mesh,
            scalars=rgb,
            rgb=True,
            preference="cell",
            opacity=_validate_opacity(opacity),
            smooth_shading=smooth_shading,
            split_sharp_edges=False,
            ambient=float(ambient),
            diffuse=float(diffuse),
            specular=LIGHT_SPECULAR,
            specular_power=LIGHT_SPECULAR_POWER,
            show_scalar_bar=False,
            show_edges=False,
            lighting=True,
            culling=False,
            render=False,
        )

        return self.cell_count


def _window_size(
    figsize: tuple[float, float],
    image_scale: int = DEFAULT_IMAGE_SCALE,
) -> tuple[int, int]:
    values = np.asarray(figsize, dtype=float)

    if (
        values.shape != (2,)
        or not np.all(np.isfinite(values))
        or np.any(values <= 0.0)
    ):
        raise ValueError(
            "figsize must contain two finite positive numbers."
        )

    if (
        not isinstance(image_scale, int)
        or isinstance(image_scale, bool)
        or image_scale < 1
    ):
        raise ValueError(
            "image_scale must be a positive integer."
        )

    return tuple(
        max(1, int(round(value * FIGURE_DPI * image_scale)))
        for value in values
    )


def _create_plotter(
    figsize: tuple[float, float] = DEFAULT_FIGSIZE,
    image_scale: int = DEFAULT_IMAGE_SCALE,
    require_depth_peeling: bool = REQUIRE_DEPTH_PEELING,
) -> pv.Plotter:
    plotter = pv.Plotter(
        off_screen=True,
        window_size=_window_size(
            figsize,
            image_scale,
        ),
        lighting="light_kit",
    )

    try:
        plotter.set_background("white")

        # The framebuffer must support an alpha channel
        # for depth peeling and transparent screenshots.
        plotter.render_window.SetAlphaBitPlanes(1)
        plotter.render_window.SetMultiSamples(0)

        supported = plotter.enable_depth_peeling(
            number_of_peels=DEPTH_PEELING_LAYERS,
            occlusion_ratio=DEPTH_PEELING_OCCLUSION_RATIO,
        )

        if require_depth_peeling and not supported:
            raise RuntimeError(
                "VTK depth peeling is unavailable. "
                "Check the OpenGL renderer and graphics "
                "driver. To test basic rendering, pass "
                "require_depth_peeling=False."
            )

        return plotter

    except Exception:
        plotter.close()
        raise


def _camera_bounds(
    positions: Mapping[Vertex, np.ndarray],
    camera_margin: float = DEFAULT_CAMERA_MARGIN,
    bounds: tuple[
        tuple[float, float],
        tuple[float, float],
        tuple[float, float],
    ] | None = None,
) -> np.ndarray:
    margin = float(camera_margin)

    if not np.isfinite(margin) or margin < 0.0:
        raise ValueError(
            "camera_margin must be finite and nonnegative."
        )

    if bounds is not None:
        result = np.asarray(bounds, dtype=float)

        if (
            result.shape != (3, 2)
            or not np.all(np.isfinite(result))
            or np.any(result[:, 1] <= result[:, 0])
        ):
            raise ValueError(
                "Each coordinate interval must have "
                "finite, strictly increasing endpoints."
            )

        return result

    coordinates = np.asarray(
        list(positions.values()),
        dtype=float,
    )

    minimum = coordinates.min(axis=0)
    maximum = coordinates.max(axis=0)

    center = 0.5 * (minimum + maximum)
    half_width = max(
        0.5 * float(np.max(maximum - minimum)),
        0.5,
    ) * (1.0 + margin)

    return np.column_stack(
        (
            center - half_width,
            center + half_width,
        )
    )


def _configure_camera(
    plotter: pv.Plotter,
    positions: Mapping[Vertex, np.ndarray],
    elev: float = DEFAULT_ELEV,
    azim: float = DEFAULT_AZIM,
    camera_margin: float = DEFAULT_CAMERA_MARGIN,
    show_axes: bool = False,
    bounds: tuple[
        tuple[float, float],
        tuple[float, float],
        tuple[float, float],
    ] | None = None,
) -> None:
    elevation = float(elev)
    azimuth = float(azim)

    if not np.isfinite(elevation) or not np.isfinite(azimuth):
        raise ValueError(
            "Camera angles must be finite."
        )

    limits = _camera_bounds(
        positions,
        camera_margin,
        bounds,
    )

    center = np.mean(limits, axis=1)
    spans = limits[:, 1] - limits[:, 0]

    e = np.deg2rad(elevation)
    a = np.deg2rad(azimuth)

    # The camera points toward the origin from the
    # specified elevation and azimuth.
    direction = np.array(
        [
            np.cos(e) * np.cos(a),
            np.cos(e) * np.sin(a),
            np.sin(e),
        ],
        dtype=float,
    )

    direction /= np.linalg.norm(direction)

    world_up = np.array(
        [0.0, 0.0, 1.0],
        dtype=float,
    )

    right = np.cross(
        world_up,
        direction,
    )

    if np.linalg.norm(right) < 1e-10:
        right = np.array(
            [0.0, 1.0, 0.0],
            dtype=float,
        )

    right /= np.linalg.norm(right)

    up = np.cross(
        direction,
        right,
    )
    up /= np.linalg.norm(up)

    distance = max(
        4.0 * float(np.max(spans)),
        1.0,
    )

    camera_position = center + distance * direction

    plotter.camera_position = (
        tuple(camera_position),
        tuple(center),
        tuple(up),
    )

    plotter.camera.parallel_projection = (
        PARALLEL_PROJECTION
    )

    # Project all eight bounding-box corners into
    # the camera's image plane. Fit their horizontal
    # and vertical extents to the actual viewport.
    corners = np.asarray(
        list(
            __import__("itertools").product(
                *(
                    (limits[i, 0], limits[i, 1])
                    for i in range(3)
                )
            )
        ),
        dtype=float,
    )

    relative = corners - center

    horizontal = relative @ right
    vertical = relative @ up

    half_horizontal = float(
        np.max(np.abs(horizontal))
    )

    half_vertical = float(
        np.max(np.abs(vertical))
    )

    width, height = plotter.window_size
    aspect = float(width) / float(height)

    parallel_scale = max(
        half_vertical,
        half_horizontal / aspect,
        0.25,
    )

    plotter.camera.parallel_scale = (
        1.06 * parallel_scale
    )

    # This must occur after adding the geometry and
    # setting the final camera. It updates near/far
    # clipping planes without replacing the view.
    plotter.reset_camera_clipping_range()

    if show_axes:
        flat_bounds = (
            limits[0, 0], limits[0, 1],
            limits[1, 0], limits[1, 1],
            limits[2, 0], limits[2, 1],
        )

        plotter.show_bounds(
            bounds=flat_bounds,
            grid=False,
            location="outer",
            ticks="outside",
            xtitle="x",
            ytitle="y",
            ztitle="z",
        )


def _save_plotter(
    plotter: pv.Plotter,
    output_path: str | Path,
    expected_cells: int,
) -> None:
    if expected_cells <= 0:
        raise RuntimeError(
            "No geometric mesh cells were submitted "
            "to the renderer."
        )

    output_path = Path(output_path)

    output_path.parent.mkdir(
        parents=True,
        exist_ok=True,
    )

    # Render the fully populated scene using the
    # final camera and clipping range.
    plotter.show(
        auto_close=False,
        interactive=False,
    )

    image = plotter.screenshot(
        filename=None,
        transparent_background=True,
        return_img=True,
    )

    if image is None:
        raise RuntimeError(
            "VTK returned no screenshot data."
        )

    image = np.asarray(image)

    if (
        image.ndim != 3
        or image.shape[2] not in (3, 4)
        or image.size == 0
    ):
        raise RuntimeError(
            "VTK returned an invalid screenshot array."
        )

    if image.shape[2] != 4:
        raise RuntimeError(
            "VTK did not return an RGBA framebuffer. "
            "Transparent rendering could not be verified."
        )

    alpha = image[:, :, 3]

    visible_pixels = int(
        np.count_nonzero(alpha > 0)
    )

    # A completely transparent image is a rendering
    # failure, even if the output PNG would contain
    # a valid image header and nonzero file size.
    if visible_pixels == 0:
        raise RuntimeError(
            "VTK produced a completely transparent "
            "screenshot despite having "
            f"{expected_cells} mesh cells. "
            "Check the OpenGL backend, depth peeling, "
            "and camera configuration."
        )

    # Reject an image containing only a tiny artifact.
    minimum_visible = max(
        16,
        int(0.00001 * alpha.size),
    )

    if visible_pixels < minimum_visible:
        raise RuntimeError(
            "VTK produced too few visible pixels "
            f"({visible_pixels}) for "
            f"{expected_cells} mesh cells."
        )

    # Save only after the framebuffer has passed
    # the visibility checks.
    plotter.screenshot(
        filename=str(output_path),
        transparent_background=True,
        return_img=False,
    )

    if (
        not output_path.is_file()
        or output_path.stat().st_size == 0
    ):
        raise RuntimeError(
            "The required output was not created: "
            f"{output_path}"
        )


def _resolve_graph_positions(
    graph,
    pos_3d: PositionMap | None,
) -> dict[Vertex, np.ndarray]:
    nodes = list(graph.nodes)

    if not nodes:
        raise ValueError(
            "Cannot render an empty graph."
        )

    if pos_3d is not None:
        positions = _validate_positions(pos_3d)

        missing = set(nodes) - set(positions)

        if missing:
            raise ValueError(
                "No positions are specified "
                f"for nodes {missing!r}."
            )

        return {
            vertex: positions[vertex]
            for vertex in nodes
        }

    try:
        import networkx as nx
    except ImportError as exc:
        raise ImportError(
            "NetworkX is required for automatic graph layouts."
        ) from exc

    planar = nx.kamada_kawai_layout(
        graph,
        weight=None,
        dim=2,
    )

    spatial = nx.spring_layout(
        graph,
        dim=3,
        seed=14,
    )

    result = {
        vertex: (
            float(planar[vertex][0]),
            float(planar[vertex][1]),
            float(spatial[vertex][2]),
        )
        for vertex in nodes
    }

    return _validate_positions(result)


def render_graph_on_axis(
    ax: pv.Plotter,
    graph,
    pos_3d: PositionMap | None = None,
    edge_values: Mapping[Edge, float] | None = None,
    filtration_value: float | None = None,
    node_color: str | None = COLOR_NODE,
    edge_color: str = COLOR_EDGE,
    highlight_edge: Edge | None = None,
    highlight_color: str = GRADIENT_HIGH,
    birth_min: float | None = None,
    birth_max: float | None = None,
    node_values: Mapping[Vertex, float] | None = None,
    elev: float = DEFAULT_ELEV,
    azim: float = DEFAULT_AZIM,
    camera_margin: float = DEFAULT_CAMERA_MARGIN,
    show_axes: bool = False,
    bounds: tuple[
        tuple[float, float],
        tuple[float, float],
        tuple[float, float],
    ] | None = None,
) -> int:
    plotter = ax

    if not isinstance(plotter, pv.Plotter):
        raise TypeError(
            "The renderer requires a pyvista.Plotter."
        )

    if graph.is_directed():
        raise ValueError(
            "The graph renderer requires an undirected graph."
        )

    if graph.is_multigraph():
        raise ValueError(
            "The graph renderer requires a simple graph."
        )

    if any(u == v for u, v in graph.edges):
        raise ValueError(
            "The graph renderer does not support self-loops."
        )

    positions = _resolve_graph_positions(
        graph,
        pos_3d,
    )

    normalized_values: dict[
        frozenset[Vertex],
        float,
    ] = {}

    if edge_values is not None:
        for edge, value in edge_values.items():
            key = _canonical_simplex(edge)

            if len(key) != 2:
                raise ValueError(
                    "Edge values require two distinct vertices."
                )

            if key in normalized_values:
                raise ValueError(
                    f"Repeated edge value for {edge!r}."
                )

            normalized_values[key] = _validate_birth(value)

        for edge in graph.edges:
            if frozenset(edge) not in normalized_values:
                raise ValueError(
                    f"Missing value for edge {edge!r}."
                )

    normalized_node_values: dict[Vertex, float] = {}

    if node_values is not None:
        unknown = set(node_values) - set(graph.nodes)

        if unknown:
            raise ValueError(
                "Node values reference "
                f"unknown vertices {unknown!r}."
            )

        normalized_node_values = {
            vertex: _validate_birth(value)
            for vertex, value in node_values.items()
        }

    if filtration_value is not None:
        filtration_value = _validate_birth(
            filtration_value
        )

        if edge_values is None:
            raise ValueError(
                "A graph filtration requires edge_values."
            )

    all_values = [
        *normalized_values.values(),
        *normalized_node_values.values(),
    ]

    default_min = min(all_values) if all_values else 0.0
    default_max = max(all_values) if all_values else 1.0

    color_min = (
        default_min
        if birth_min is None
        else _validate_birth(birth_min)
    )

    color_max = (
        default_max
        if birth_max is None
        else _validate_birth(birth_max)
    )

    if color_max < color_min:
        raise ValueError(
            "birth_max must be at least birth_min."
        )

    highlighted = (
        _canonical_simplex(highlight_edge)
        if highlight_edge is not None
        else None
    )

    if highlighted is not None and len(highlighted) != 2:
        raise ValueError(
            "highlight_edge requires two distinct vertices."
        )

    ordinary_edges = _MeshBatch()
    highlighted_edges = _MeshBatch()
    vertices_batch = _MeshBatch()

    for u, v in graph.edges:
        key = frozenset((u, v))
        value = normalized_values.get(key)

        if (
            filtration_value is not None
            and value is not None
            and value > filtration_value
        ):
            continue

        if key == highlighted:
            color = highlight_color
            radius = HIGHLIGHT_EDGE_RADIUS
            batch = highlighted_edges

        elif value is not None:
            color = _birth_color(
                value, color_min, color_max
            )
            radius = EDGE_RADIUS
            batch = ordinary_edges

        else:
            color = edge_color
            radius = EDGE_RADIUS
            batch = ordinary_edges

        batch.add(
            _edge_mesh(
                positions[u],
                positions[v],
                radius=radius,
            ),
            color,
        )

    for vertex in graph.nodes:
        value = normalized_node_values.get(vertex)

        if (
            filtration_value is not None
            and value is not None
            and value > filtration_value
        ):
            continue

        if node_color is not None:
            color = node_color
        elif value is not None:
            color = _birth_color(
                value, color_min, color_max
            )
        else:
            color = COLOR_NODE

        vertices_batch.add(
            _sphere_mesh(positions[vertex]),
            color,
        )

    # Add every actor before setting the camera.
    total_cells = 0

    total_cells += ordinary_edges.draw(
        plotter,
        opacity=EDGE_ALPHA,
    )

    total_cells += highlighted_edges.draw(
        plotter,
        opacity=EDGE_ALPHA,
    )

    total_cells += vertices_batch.draw(
        plotter,
        opacity=NODE_ALPHA,
    )

    _configure_camera(
        plotter=plotter,
        positions=positions,
        elev=elev,
        azim=azim,
        camera_margin=camera_margin,
        show_axes=show_axes,
        bounds=bounds,
    )

    return total_cells


def render_graph(
    graph,
    output_path: str | Path,
    pos_3d: PositionMap | None = None,
    edge_values: Mapping[Edge, float] | None = None,
    filtration_value: float | None = None,
    node_color: str | None = COLOR_NODE,
    edge_color: str = COLOR_EDGE,
    highlight_edge: Edge | None = None,
    highlight_color: str = GRADIENT_HIGH,
    figsize: tuple[float, float] = DEFAULT_FIGSIZE,
    require_depth_peeling: bool = REQUIRE_DEPTH_PEELING,
    image_scale: int = DEFAULT_IMAGE_SCALE,
    **kwargs,
) -> None:
    plotter = _create_plotter(
        figsize=figsize,
        image_scale=image_scale,
        require_depth_peeling=require_depth_peeling,
    )

    try:
        total_cells = render_graph_on_axis(
            ax=plotter,
            graph=graph,
            pos_3d=pos_3d,
            edge_values=edge_values,
            filtration_value=filtration_value,
            node_color=node_color,
            edge_color=edge_color,
            highlight_edge=highlight_edge,
            highlight_color=highlight_color,
            **kwargs,
        )

        _save_plotter(
            plotter,
            output_path,
            expected_cells=total_cells,
        )

    finally:
        plotter.close()


def render_filtration_on_axis(
    ax: pv.Plotter,
    positions: PositionMap,
    edges: Sequence[EdgeSpec],
    triangles: Sequence[TriangleSpec],
    tetrahedra: Sequence[TetrahedronSpec],
    filtration_time: float,
    vertex_births: BirthMap | None = None,
    birth_min: float | None = None,
    birth_max: float | None = None,
    node_color: str | None = None,
    elev: float = DEFAULT_ELEV,
    azim: float = DEFAULT_AZIM,
    camera_margin: float = DEFAULT_CAMERA_MARGIN,
    show_axes: bool = False,
    bounds: tuple[
        tuple[float, float],
        tuple[float, float],
        tuple[float, float],
    ] | None = None,
) -> int:
    plotter = ax

    if not isinstance(plotter, pv.Plotter):
        raise TypeError(
            "The renderer requires a pyvista.Plotter."
        )

    normalized_positions = _validate_positions(
        positions
    )

    edge_births = _normalize_filtration_simplices(
        edges,
        dimension=1,
        positions=normalized_positions,
    )

    triangle_births = _normalize_filtration_simplices(
        triangles,
        dimension=2,
        positions=normalized_positions,
    )

    tetrahedron_births = _normalize_filtration_simplices(
        tetrahedra,
        dimension=3,
        positions=normalized_positions,
    )

    normalized_vertex_births = _normalize_vertex_births(
        positions=normalized_positions,
        vertex_births=vertex_births,
        edge_births=edge_births,
        triangle_births=triangle_births,
        tetrahedron_births=tetrahedron_births,
    )

    _validate_filtration(
        vertex_births=normalized_vertex_births,
        edge_births=edge_births,
        triangle_births=triangle_births,
        tetrahedron_births=tetrahedron_births,
    )

    filtration_time = _validate_birth(
        filtration_time
    )

    all_births = [
        *normalized_vertex_births.values(),
        *edge_births.values(),
        *triangle_births.values(),
        *tetrahedron_births.values(),
    ]

    color_min = (
        min(all_births)
        if birth_min is None
        else _validate_birth(birth_min)
    )

    color_max = (
        max(all_births)
        if birth_max is None
        else _validate_birth(birth_max)
    )

    if color_max < color_min:
        raise ValueError(
            "birth_max must be at least birth_min."
        )

    active_tetrahedra: dict[
        frozenset[Vertex], float
    ] = {}

    for simplex, birth in tetrahedron_births.items():
        if birth > filtration_time:
            continue

        vertices = _simplex_coordinates(
            simplex,
            normalized_positions,
        )

        if _is_nondegenerate_tetrahedron(vertices):
            active_tetrahedra[simplex] = birth

    tetrahedral_faces: set[
        frozenset[Vertex]
    ] = set()

    for simplex in active_tetrahedra:
        for face in combinations(simplex, 3):
            tetrahedral_faces.add(frozenset(face))

    tetrahedron_batch = _MeshBatch()
    triangle_batch = _MeshBatch()
    edge_batch = _MeshBatch()
    vertex_batch = _MeshBatch()

    # Preserve all geometrically nondegenerate
    # tetrahedral surfaces, without face culling.
    for simplex, birth in active_tetrahedra.items():
        color = _birth_color(
            birth,
            color_min,
            color_max,
        )

        labels = tuple(simplex)

        for omitted in range(4):
            face_labels = [
                labels[index]
                for index in range(4)
                if index != omitted
            ]

            face = np.asarray(
                [
                    normalized_positions[label]
                    for label in face_labels
                ],
                dtype=float,
            )

            normal = np.cross(
                face[1] - face[0],
                face[2] - face[0],
            )

            opposite = normalized_positions[
                labels[omitted]
            ]

            if np.dot(
                normal,
                opposite - face[0],
            ) > 0.0:
                face = face[[0, 2, 1]]

            tetrahedron_batch.add(
                _triangle_mesh(face),
                color,
            )

    # Draw triangles that are not already represented
    # by active, nondegenerate tetrahedra.
    for simplex, birth in triangle_births.items():
        if birth > filtration_time:
            continue

        if simplex in tetrahedral_faces:
            continue

        vertices = _simplex_coordinates(
            simplex,
            normalized_positions,
        )

        triangle_batch.add(
            _triangle_mesh(vertices),
            _birth_color(
                birth,
                color_min,
                color_max,
            ),
        )

    # Genuine cylindrical edges.
    for simplex, birth in edge_births.items():
        if birth > filtration_time:
            continue

        vertices = _simplex_coordinates(
            simplex,
            normalized_positions,
        )

        edge_batch.add(
            _edge_mesh(
                vertices[0],
                vertices[1],
            ),
            _birth_color(
                birth,
                color_min,
                color_max,
            ),
        )

    # Genuine spherical vertices.
    for vertex, birth in normalized_vertex_births.items():
        if birth > filtration_time:
            continue

        color = (
            _birth_color(
                birth,
                color_min,
                color_max,
            )
            if node_color is None
            else node_color
        )

        vertex_batch.add(
            _sphere_mesh(
                normalized_positions[vertex]
            ),
            color,
        )

    # Submit all meshes before the final camera setup.
    # VTK handles geometric depth; no manually assigned
    # simplex-dimension z-orders are used.
    total_cells = 0

    total_cells += tetrahedron_batch.draw(
        plotter,
        opacity=TETRAHEDRON_ALPHA,
        ambient=FACE_LIGHT_AMBIENT,
        diffuse=FACE_LIGHT_DIFFUSE,
        smooth_shading=False,
    )

    total_cells += triangle_batch.draw(
        plotter,
        opacity=TRIANGLE_ALPHA,
        ambient=FACE_LIGHT_AMBIENT,
        diffuse=FACE_LIGHT_DIFFUSE,
        smooth_shading=False,
    )

    total_cells += edge_batch.draw(
        plotter,
        opacity=EDGE_ALPHA,
        ambient=LIGHT_AMBIENT,
        diffuse=LIGHT_DIFFUSE,
        smooth_shading=True,
    )

    total_cells += vertex_batch.draw(
        plotter,
        opacity=NODE_ALPHA,
        ambient=LIGHT_AMBIENT,
        diffuse=LIGHT_DIFFUSE,
        smooth_shading=True,
    )

    _configure_camera(
        plotter=plotter,
        positions=normalized_positions,
        elev=elev,
        azim=azim,
        camera_margin=camera_margin,
        show_axes=show_axes,
        bounds=bounds,
    )

    return total_cells


def render_simplicial_filtration(
    positions: PositionMap,
    edges: Sequence[EdgeSpec],
    triangles: Sequence[TriangleSpec],
    tetrahedra: Sequence[TetrahedronSpec],
    filtration_time: float,
    output_path: str | Path,
    vertex_births: BirthMap | None = None,
    birth_min: float | None = None,
    birth_max: float | None = None,
    node_color: str | None = None,
    figsize: tuple[float, float] = DEFAULT_FIGSIZE,
    require_depth_peeling: bool = REQUIRE_DEPTH_PEELING,
    image_scale: int = DEFAULT_IMAGE_SCALE,
    **kwargs,
) -> None:
    plotter = _create_plotter(
        figsize=figsize,
        image_scale=image_scale,
        require_depth_peeling=require_depth_peeling,
    )

    try:
        total_cells = render_filtration_on_axis(
            ax=plotter,
            positions=positions,
            edges=edges,
            triangles=triangles,
            tetrahedra=tetrahedra,
            filtration_time=filtration_time,
            vertex_births=vertex_births,
            birth_min=birth_min,
            birth_max=birth_max,
            node_color=node_color,
            **kwargs,
        )

        _save_plotter(
            plotter,
            output_path,
            expected_cells=total_cells,
        )

    finally:
        plotter.close()


def render_filtration_family(
    positions: PositionMap,
    edges: Sequence[EdgeSpec],
    triangles: Sequence[TriangleSpec],
    tetrahedra: Sequence[TetrahedronSpec],
    filtration_times: Sequence[float],
    output_dir: str | Path,
    stem: str = "filtration_step",
    vertex_births: BirthMap | None = None,
    birth_min: float | None = None,
    birth_max: float | None = None,
    node_color: str | None = None,
    figsize: tuple[float, float] = DEFAULT_FIGSIZE,
    **kwargs,
) -> None:
    normalized_positions = _validate_positions(
        positions
    )

    edge_births = _normalize_filtration_simplices(
        edges, 1, normalized_positions
    )

    triangle_births = _normalize_filtration_simplices(
        triangles, 2, normalized_positions
    )

    tetrahedron_births = _normalize_filtration_simplices(
        tetrahedra, 3, normalized_positions
    )

    normalized_vertex_births = _normalize_vertex_births(
        normalized_positions,
        vertex_births,
        edge_births,
        triangle_births,
        tetrahedron_births,
    )

    _validate_filtration(
        normalized_vertex_births,
        edge_births,
        triangle_births,
        tetrahedron_births,
    )

    all_births = [
        *normalized_vertex_births.values(),
        *edge_births.values(),
        *triangle_births.values(),
        *tetrahedron_births.values(),
    ]

    fixed_min = (
        min(all_births)
        if birth_min is None
        else _validate_birth(birth_min)
    )

    fixed_max = (
        max(all_births)
        if birth_max is None
        else _validate_birth(birth_max)
    )

    if fixed_max < fixed_min:
        raise ValueError(
            "birth_max must be at least birth_min."
        )

    output_dir = Path(output_dir)
    output_dir.mkdir(parents=True, exist_ok=True)

    for index, time in enumerate(
        filtration_times,
        start=1,
    ):
        render_simplicial_filtration(
            positions=positions,
            edges=edges,
            triangles=triangles,
            tetrahedra=tetrahedra,
            filtration_time=time,
            output_path=(
                output_dir
                / f"{stem}_{index:02d}.png"
            ),
            vertex_births=normalized_vertex_births,
            birth_min=fixed_min,
            birth_max=fixed_max,
            node_color=node_color,
            figsize=figsize,
            **kwargs,
        )


def render_simplicial_complex(
    positions: PositionMap,
    edges: Sequence[EdgeSpec],
    triangles: Sequence[TriangleSpec],
    tetrahedra: Sequence[TetrahedronSpec],
    output_path: str | Path,
    vertex_births: BirthMap | None = None,
    birth_min: float | None = None,
    birth_max: float | None = None,
    node_color: str | None = None,
    figsize: tuple[float, float] = DEFAULT_FIGSIZE,
    **kwargs,
) -> None:
    all_births = [
        *(float(entry[-1]) for entry in edges),
        *(float(entry[-1]) for entry in triangles),
        *(float(entry[-1]) for entry in tetrahedra),
    ]

    if vertex_births is not None:
        all_births.extend(
            float(value)
            for value in vertex_births.values()
        )

    filtration_time = (
        max(all_births)
        if all_births
        else 0.0
    )

    render_simplicial_filtration(
        positions=positions,
        edges=edges,
        triangles=triangles,
        tetrahedra=tetrahedra,
        filtration_time=filtration_time,
        output_path=output_path,
        vertex_births=vertex_births,
        birth_min=birth_min,
        birth_max=birth_max,
        node_color=node_color,
        figsize=figsize,
        **kwargs,
    )


def visualize_simplicial_complex_3d(
    G,
    output_path: str | Path,
    pos_3d: PositionMap | None = None,
    edge_values: Mapping[Edge, float] | None = None,
    filtration_value: float | None = None,
    node_color: str | None = COLOR_NODE,
    highlight_edge: Edge | None = None,
    highlight_color: str = GRADIENT_HIGH,
    **kwargs,
) -> None:
    render_graph(
        graph=G,
        output_path=output_path,
        pos_3d=pos_3d,
        edge_values=edge_values,
        filtration_value=filtration_value,
        node_color=node_color,
        highlight_edge=highlight_edge,
        highlight_color=highlight_color,
        **kwargs,
    )


def visualize_filtration_simplicial_complex_3d(
    output_path: str | Path,
    positions: PositionMap,
    edges: Sequence[EdgeSpec],
    triangles: Sequence[TriangleSpec],
    tetrahedra: Sequence[TetrahedronSpec],
    filtration_time: float,
    birth_min: float | None = None,
    birth_max: float | None = None,
    node_color: str | None = None,
    camera_zoom: float = 0.62,
    vertex_births: BirthMap | None = None,
    **kwargs,
) -> None:
    camera_zoom = float(camera_zoom)

    if (
        not np.isfinite(camera_zoom)
        or camera_zoom <= 0.0
    ):
        raise ValueError(
            "camera_zoom must be finite and positive."
        )

    camera_margin = max(
        0.0,
        1.0 / camera_zoom - 1.0,
    )

    if "camera_margin" in kwargs:
        camera_margin = kwargs.pop(
            "camera_margin"
        )

    render_simplicial_filtration(
        positions=positions,
        edges=edges,
        triangles=triangles,
        tetrahedra=tetrahedra,
        filtration_time=filtration_time,
        output_path=output_path,
        vertex_births=vertex_births,
        birth_min=birth_min,
        birth_max=birth_max,
        node_color=node_color,
        camera_margin=camera_margin,
        **kwargs,
    )
