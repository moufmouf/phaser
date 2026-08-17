var SubmitterTilemapGPULayer = require('../../../../src/renderer/webgl/renderNodes/submitter/SubmitterTilemapGPULayer');
var TransformMatrix = require('../../../../src/gameobjects/components/TransformMatrix');

var STRIDE_FLOATS = 4;

/**
 * Runs the submitter against stubbed collaborators, using real transform
 * matrices so the emitted quad is genuinely computed rather than asserted
 * against a reimplementation.
 *
 * Returns the four vertices as { x, y, u, v }, or null when nothing was drawn.
 */
function submit (tilemapLayer)
{
    var vertexF32 = new Float32Array(4 * STRIDE_FLOATS);
    var drawCalls = 0;

    var submitter = {
        manager: {
            renderer: {
                drawElements: function () { drawCalls++; },
                setProjectionMatrixFromDrawingContext: function () {}
            },
            startStandAloneRender: function () {}
        },
        onRunBegin: function () {},
        onRunEnd: function () {},
        updateRenderOptions: function () {},
        setupUniforms: function () {},
        programManager: {
            getCurrentProgramSuite: function () { return { program: {}, vao: {} }; },
            applyUniforms: function () {}
        },
        vertexBufferLayout: {
            layout: { stride: STRIDE_FLOATS * 4 },
            buffer: {
                viewF32: vertexF32,
                update: function () {}
            }
        },
        _spriteMatrix: new TransformMatrix(),
        _calcMatrix: new TransformMatrix(),
        _quad: new Float32Array(8)
    };

    var drawingContext = {
        camera: { getViewMatrix: function () { return new TransformMatrix(); }, scrollX: 0, scrollY: 0 },
        useCanvas: false,
        width: 800,
        height: 600,
        renderer: submitter.manager.renderer
    };

    SubmitterTilemapGPULayer.prototype.run.call(submitter, drawingContext, tilemapLayer);

    if (drawCalls === 0)
    {
        return null;
    }

    var vertices = [];

    for (var i = 0; i < 4; i++)
    {
        vertices.push({
            x: vertexF32[i * STRIDE_FLOATS],
            y: vertexF32[i * STRIDE_FLOATS + 1],
            u: vertexF32[i * STRIDE_FLOATS + 2],
            v: vertexF32[i * STRIDE_FLOATS + 3]
        });
    }

    return vertices;
}

/**
 * A layer 10x10 tiles of 32px, placed at the origin.
 */
function createTilemapLayer (contentBounds)
{
    return {
        x: 0,
        y: 0,
        width: 320,
        height: 320,
        scaleX: 1,
        scaleY: 1,
        scrollFactorX: 1,
        scrollFactorY: 1,
        alpha: 1,
        lighting: false,
        timeElapsed: 0,
        layer: { width: 10, height: 10 },
        contentBounds: contentBounds,
        layerDataTexture: { width: 10, height: 10 },
        tileset: {
            glTexture: {},
            columns: 4,
            tileWidth: 32,
            tileHeight: 32,
            tileMargin: 0,
            tileSpacing: 0,
            getAnimationDataIndexMap: function () { return new Map(); },
            getAnimationDataTexture: function () { return { width: 1, height: 1 }; }
        }
    };
}

/**
 * Compares vertices allowing for the precision of the Float32Array they were
 * read back from.
 */
function expectVertices (actual, expected)
{
    expect(actual).not.toBeNull();
    expect(actual.length).toBe(expected.length);

    for (var i = 0; i < expected.length; i++)
    {
        expect(actual[i].x).toBeCloseTo(expected[i].x, 4);
        expect(actual[i].y).toBeCloseTo(expected[i].y, 4);
        expect(actual[i].u).toBeCloseTo(expected[i].u, 6);
        expect(actual[i].v).toBeCloseTo(expected[i].v, 6);
    }
}

describe('SubmitterTilemapGPULayer quad clipping', function ()
{
    it('should emit the full quad when the layer holds tiles everywhere', function ()
    {
        var vertices = submit(createTilemapLayer({ x: 0, y: 0, width: 10, height: 10 }));

        // Bottom Left, Top Left, Bottom Right, Top Right.
        expectVertices(vertices, [
            { x: 0, y: 320, u: 0, v: 0 },
            { x: 0, y: 0, u: 0, v: 1 },
            { x: 320, y: 320, u: 1, v: 0 },
            { x: 320, y: 0, u: 1, v: 1 }
        ]);
    });

    it('should emit the same full quad when no content bounds are present', function ()
    {
        // Guards game objects that drive this submitter without providing bounds.
        var vertices = submit(createTilemapLayer(undefined));

        expectVertices(vertices, [
            { x: 0, y: 320, u: 0, v: 0 },
            { x: 0, y: 0, u: 0, v: 1 },
            { x: 320, y: 320, u: 1, v: 0 },
            { x: 320, y: 0, u: 1, v: 1 }
        ]);
    });

    it('should clip the quad and its texture coordinates to the tiles held', function ()
    {
        // Tiles occupy columns 2-3 and rows 4-6, so the quad spans
        // x 64..128 and y 128..224, with texture coordinates to match.
        var vertices = submit(createTilemapLayer({ x: 2, y: 4, width: 2, height: 3 }));

        expectVertices(vertices, [
            { x: 64, y: 224, u: 0.2, v: 0.3 },
            { x: 64, y: 128, u: 0.2, v: 0.6 },
            { x: 128, y: 224, u: 0.4, v: 0.3 },
            { x: 128, y: 128, u: 0.4, v: 0.6 }
        ]);
    });

    it('should size the clipped quad from the tiles held, wherever the layer sits', function ()
    {
        // Asserted as a size rather than an absolute position: on a layer whose
        // x/y are non-zero the quad's origin is currently offset by the separate
        // double-position bug, which this change neither causes nor fixes.
        var tilemapLayer = createTilemapLayer({ x: 1, y: 1, width: 1, height: 1 });
        tilemapLayer.x = 100;
        tilemapLayer.y = 200;

        var vertices = submit(tilemapLayer);

        expect(vertices[2].x - vertices[0].x).toBeCloseTo(32, 4);
        expect(vertices[0].y - vertices[1].y).toBeCloseTo(32, 4);
        expect(vertices[0].u).toBeCloseTo(0.1, 6);
        expect(vertices[2].u).toBeCloseTo(0.2, 6);
    });

    it('should not draw a layer that holds no tiles', function ()
    {
        expect(submit(createTilemapLayer({ x: 0, y: 0, width: 0, height: 0 }))).toBeNull();
    });
});
