var TilemapGPULayer = require('../../src/tilemaps/TilemapGPULayer');

/**
 * Builds a layer whose cells are empty (index -1) except for the ones listed in
 * `tiles`, given as [ x, y ] pairs.
 */
function createLayer (width, height, tiles)
{
    var data = [];

    for (var y = 0; y < height; y++)
    {
        data[y] = [];

        for (var x = 0; x < width; x++)
        {
            data[y][x] = { index: -1, flipX: false, flipY: false, rotation: 0 };
        }
    }

    for (var i = 0; i < tiles.length; i++)
    {
        data[tiles[i][1]][tiles[i][0]].index = 1;
    }

    return { width: width, height: height, data: data };
}

/**
 * Invokes `generateLayerDataTexture` against the minimum surface it touches,
 * without booting a renderer.
 */
function generateBounds (layer)
{
    var target = {
        layer: layer,
        tileset: {
            firstgid: 1,
            getAnimationDataIndexMap: function () { return new Map(); }
        },
        scene: {
            renderer: {
                createUint8ArrayTexture: function () { return { destroy: function () {} }; }
            }
        },
        layerDataTexture: null,
        contentBounds: { x: 0, y: 0, width: 0, height: 0 }
    };

    TilemapGPULayer.prototype.generateLayerDataTexture.call(target);

    return target.contentBounds;
}

describe('TilemapGPULayer content bounds', function ()
{
    it('should cover the whole layer when every cell holds a tile', function ()
    {
        var tiles = [];

        for (var y = 0; y < 4; y++)
        {
            for (var x = 0; x < 6; x++)
            {
                tiles.push([ x, y ]);
            }
        }

        expect(generateBounds(createLayer(6, 4, tiles))).toEqual({ x: 0, y: 0, width: 6, height: 4 });
    });

    it('should tighten around a small cluster of tiles', function ()
    {
        // The case that motivates this: a "door" layer of four tiles on a large
        // map. Its quad should cover those four cells, not the whole layer.
        var bounds = generateBounds(createLayer(98, 70, [ [ 40, 30 ], [ 41, 30 ], [ 40, 31 ], [ 41, 31 ] ]));

        expect(bounds).toEqual({ x: 40, y: 30, width: 2, height: 2 });
    });

    it('should span every tile when they are scattered', function ()
    {
        var bounds = generateBounds(createLayer(20, 10, [ [ 3, 8 ], [ 17, 1 ], [ 9, 4 ] ]));

        expect(bounds).toEqual({ x: 3, y: 1, width: 15, height: 8 });
    });

    it('should report a single tile as a one-by-one region', function ()
    {
        expect(generateBounds(createLayer(20, 10, [ [ 7, 2 ] ]))).toEqual({ x: 7, y: 2, width: 1, height: 1 });
    });

    it('should report an empty region for a layer holding no tiles', function ()
    {
        expect(generateBounds(createLayer(20, 10, []))).toEqual({ x: 0, y: 0, width: 0, height: 0 });
    });

    it('should recalculate the region when the layer is regenerated', function ()
    {
        var layer = createLayer(20, 10, [ [ 5, 5 ] ]);
        var target = {
            layer: layer,
            tileset: {
                firstgid: 1,
                getAnimationDataIndexMap: function () { return new Map(); }
            },
            scene: {
                renderer: {
                    createUint8ArrayTexture: function () { return { destroy: function () {} }; }
                }
            },
            layerDataTexture: null,
            contentBounds: { x: 0, y: 0, width: 0, height: 0 }
        };

        TilemapGPULayer.prototype.generateLayerDataTexture.call(target);
        expect(target.contentBounds).toEqual({ x: 5, y: 5, width: 1, height: 1 });

        layer.data[9][19].index = 1;
        TilemapGPULayer.prototype.generateLayerDataTexture.call(target);

        expect(target.contentBounds).toEqual({ x: 5, y: 5, width: 15, height: 5 });
    });
});
