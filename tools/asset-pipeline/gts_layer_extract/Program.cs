// Standalone Granite TileSet (GTS) layer extractor for textures_v4 (Bannerlord).
// Uses GraniteLib (metadata reader) + BCnEncoder/FastLZ/LZ4 to transcode tiles to uncompressed RGBA TGA.
//
// Fixes over the stock reader:
//  * Layer-2 RGB mask tiles stored as codec=0/size=3 (RGB solid) are decoded with alpha=255.
//  * When the Granite project layer is LARGER than the GTS texture descriptor (step = td.Width / layerWidth
//    would be 0), the descriptor grid is used (512x512 for colour masks, 4096x4096 for vlandia_helmet).
//    This recovers the real colour masks instead of a one-tile-repeated grid.
//
// Usage: GtsLayerExtract <path-to-Bannerlord.gts> <jobs.tsv> <outDir>
// jobs.tsv: one job per line: <outFileBasename>\t<textureDescriptorName(id)>\t<layerIndex>[\t<stem>]
// Layers: 0 typically diffuse / colour-mask asset, 1 normal, 2 spec/gloss. TGA orientation = top-left origin after
// the vertical flip used by the stock CLI (all WebP consumers then use flipY=false).
using System;
using System.IO;
using System.Linq;
using System.Text;
using System.Reflection;
using System.Collections.Generic;
using System.Buffers;
using BCnEncoder.Decoder;
using BCnEncoder.Shared;
using GraniteLib;
using GraniteLib.GDEX;
using GraniteLib.TileSet;
using DotFastLZ.Compression;
using K4os.Compression.LZ4;

class Extractor {
  static string gtsPath; static string dir; static TileSetFile ts; static uint TW, TH, Border, TWn, THn, LayersN;
  static string[] layerFormats; static int[] layerDataTypes; static uint[] layerDefaults;
  static Dictionary<int, FileStream> pageStreams = new Dictionary<int, FileStream>();
  static Dictionary<string, TextureDescriptor> texById = new Dictionary<string, TextureDescriptor>();
  static LevelInfo level0; static Dictionary<string, object> assetById = new Dictionary<string, object>();

  static void Main(string[] args) {
    gtsPath = args[0]; string jobsFile = args[1]; string outDir = args.Length>2 ? args[2] : null;
    if (!File.Exists(gtsPath)) { Console.Error.WriteLine("missing gts " + gtsPath); Environment.Exit(2); }
    using var fs = File.OpenRead(gtsPath);
    ts = new TileSetFile(); ts.Initialize(fs);
    dir = Path.GetDirectoryName(Path.GetFullPath(gtsPath));
    TW=ts.TileWidth; TH=ts.TileHeight; Border=ts.TileBorder; TWn=TW-2*Border; THn=TH-2*Border; LayersN=(uint)ts.LayerInfos.Count;
    level0 = ts.LevelInfos[0];
    var list = ts.Metadata[GDEXTags.LayerInfo].GetObjectList();
    layerFormats = new string[LayersN]; layerDataTypes = new int[LayersN]; layerDefaults=new uint[LayersN];
    for (int l=0;l<LayersN;l++) {
      layerFormats[l] = list[l][GDEXTags.FormatType].GetString();
      layerDefaults[l] = ts.LayerInfos[l].DefaultColor;
      layerDataTypes[l] = (int)ts.LayerInfos[l].DataType;
      Console.WriteLine($"gts={Path.GetFileName(gtsPath)} tile={TW}x{TH} border={Border} layer{l} fmt={layerFormats[l]} dataType={ts.LayerInfos[l].DataType} default=0x{layerDefaults[l]:X8}");
    }
    foreach (var t in ts.GetTextures()) { var td = TextureDescriptor.FromGDEXItem(t); texById[td.Name] = td; }
    try { object proj = ts.GetType().GetMethod("GetProject").Invoke(ts, null); var ia = Get(proj, "ImportedAssets") as System.Collections.IEnumerable; if (ia != null) foreach (var a in ia) { var nm = Get(a, "Name") as string; if (nm != null) assetById[nm] = a; } Console.WriteLine("projectAssets=" + assetById.Count); } catch (Exception e) { Console.WriteLine("project read failed: " + e.Message); }
    Console.WriteLine($"textures={texById.Count}");
    int ok=0, fail=0;
    foreach (var raw in File.ReadAllLines(jobsFile)) {
      var line = raw.Trim(); if (line.Length==0 || line.StartsWith("#")) continue;
      var parts = line.Split('\t');
      string outPath = parts[0]; string id = parts[1]; int layer = int.Parse(parts[2]);
      string stem = parts.Length>3 ? parts[3] : Path.GetFileNameWithoutExtension(outPath);
      try {
        if (!texById.TryGetValue(id, out var td)) throw new Exception("texture id not found: " + id);
        if (layer < 0 || layer >= LayersN) throw new Exception("bad layer " + layer);
        string outFile = outPath;
        if (outDir != null) outFile = Path.Combine(outDir, Path.GetFileName(outPath));
        ExtractLayer(td, layer, outFile);
        Console.WriteLine($"OK {stem} id={id} layer={layer} -> {outFile}");
        ok++;
      } catch (Exception ex) { Console.WriteLine($"FAIL {stem} id={id} layer={layer}: {ex.GetType().Name}: {ex.Message}"); fail++; }
    }
    Console.WriteLine($"SUMMARY ok={ok} fail={fail}");
    Environment.Exit(fail == 0 ? 0 : 1);
  }

  static FileStream GetPage(uint pageFileIndex) {
    if (pageStreams.TryGetValue((int)pageFileIndex, out var f)) return f;
    var pfi = ts.PageFileInfos[(int)pageFileIndex];
    string path = Path.Combine(dir, pfi.FileName);
    f = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite);
    pageStreams[(int)pageFileIndex] = f; return f;
  }

  static ColorRgba32 Solid(uint packed) {
    // packed as ImageSharp Rgba32: 0xAABBGGRR
    return new ColorRgba32((byte)(packed & 0xFF), (byte)((packed>>8)&0xFF), (byte)((packed>>16)&0xFF), (byte)((packed>>24)&0xFF));
  }

  static ColorRgba32[] Transcode(uint pageFileIndex, int pageIndex, int tileIndex, string fmt) {
    var pfi = ts.PageFileInfos[(int)pageFileIndex];
    var stream = GetPage(pageFileIndex);
    long startPageOffset = (long)pageIndex * ts.CustomPageSize;
    long pageOffset = pageIndex == 0 ? 0x18 : startPageOffset;
    stream.Position = pageOffset + ((long)tileIndex * 4) + 4;
    Span<byte> b4 = stackalloc byte[4];
    stream.ReadExactly(b4); uint rel = BitConverter.ToUInt32(b4);
    long tileOffset = startPageOffset + rel;
    stream.Position = tileOffset;
    Span<byte> hdr = stackalloc byte[12]; stream.ReadExactly(hdr);
    uint codec=BitConverter.ToUInt32(hdr.Slice(0,4)), parameterId=BitConverter.ToUInt32(hdr.Slice(4,4)), size=BitConverter.ToUInt32(hdr.Slice(8,4));
    if (!ts.ParameterBlockInfos.ContainsKey(parameterId)) throw new Exception($"parameter block missing pageFile={pfi.FileName} page={pageIndex} tile={tileIndex} pid={parameterId}");
    byte[] compressed = new byte[size]; stream.ReadExactly(compressed);
    ColorRgba32[] result = new ColorRgba32[TW*TH];
    if (codec == 0) {
      ColorRgba32 c;
      if (size == 2) c = new ColorRgba32(compressed[0], compressed[1], 0, 0xFF);
      else if (size == 3) c = new ColorRgba32(compressed[0], compressed[1], compressed[2], 0xFF);
      else if (size == 4) c = new ColorRgba32(compressed[0], compressed[1], compressed[2], compressed[3]);
      else throw new Exception($"unsupported solid size {size} codec=0 fmt={fmt} page={pageIndex} tile={tileIndex}");
      result.AsSpan().Fill(c);
      return result;
    }
    byte[] output = ArrayPool<byte>.Shared.Rent(0x10000);
    try {
      long read;
      if (codec == 4) read = LZ4Codec.Decode(compressed, output);
      else if (codec == 9) read = FastLZ.Decompress(compressed, (int)size, output, 0x10000);
      else throw new Exception($"codec {codec} not supported");
      if (read <= 0) throw new Exception($"decompress failed codec={codec} read={read} size={size}");
      CompressionFormat format = fmt switch {
        "BC7" => CompressionFormat.Bc7, "BC5" => CompressionFormat.Bc5, "BC4" => CompressionFormat.Bc4, "BC3" => CompressionFormat.Bc3, "BC1" => CompressionFormat.Bc1,
        _ => throw new Exception("format not implemented: " + fmt) };
      var dec = new BcDecoder();
      result = dec.DecodeRaw(output, (int)TW, (int)TH, format);
      return result;
    } finally { ArrayPool<byte>.Shared.Return(output); }
  }

  static object Get(object o, string name) {
    if (o == null) return null;
    var pi = o.GetType().GetProperty(name, BindingFlags.Public|BindingFlags.NonPublic|BindingFlags.Instance);
    if (pi != null) return pi.GetValue(o);
    var fi = o.GetType().GetField(name, BindingFlags.Public|BindingFlags.NonPublic|BindingFlags.Instance);
    return fi?.GetValue(o);
  }

  static void ExtractLayer(TextureDescriptor td, int layer, string outPath) {
    string fmt = layerFormats[layer];
    uint tw=td.Width, th=td.Height; uint stepX=1, stepY=1;
    if (assetById.TryGetValue(td.Name, out var asset)) {
      var layers = Get(asset, "Layers") as Array;
      if (layers == null || layer >= layers.Length) throw new Exception($"layer {layer} >= project asset layers {layers?.Length}");
      var texObj = Get(Get(layers.GetValue(layer), "Textures"), "Texture");
      uint lw = Convert.ToUInt32(Get(texObj, "Width")), lh = Convert.ToUInt32(Get(texObj, "Height"));
      if (lw == 0 || lh == 0) throw new Exception("project layer size is zero");
      tw = lw; th = lh; stepX = td.Width / lw; stepY = td.Height / lh;
      if (stepX == 0 || stepY == 0) {
        // Project layer exceeds the descriptor: the descriptor is the ground truth tile grid.
        Console.WriteLine($"WARN project layer {lw}x{lh} larger than descriptor {td.Width}x{td.Height} for {td.Name} layer {layer}; using descriptor grid step=1");
        tw = td.Width; th = td.Height; stepX = 1; stepY = 1;
      }
    } else {
      Console.WriteLine("WARN no project asset for " + td.Name + "; using descriptor size");
    }
    uint wn=TWn, hn=THn, ntx=tw/wn, nty=th/hn, ofsx=td.X/wn, ofsy=td.Y/hn;
    if (ntx*wn != tw || nty*hn != th) Console.WriteLine($"WARN non-aligned texture {td.Name} {tw}x{th}");
    ColorRgba32[] pixels = new ColorRgba32[(int)(tw*th)];
    pixels.AsSpan().Fill(Solid(layerDefaults[layer]));
    bool tangent = layerDataTypes[layer] == (int)DataType.X8Y8Z0_TANGENT;
    byte defB = (byte)((layerDefaults[layer]>>16)&0xFF), defA=(byte)((layerDefaults[layer]>>24)&0xFF);
    for (uint cy=0; cy<nty; cy++) for (uint cx=0; cx<ntx; cx++) {
      uint tX = cx*stepX + ofsx, tY = cy*stepY + ofsy;
      TileInfo ti = level0.TileInfos[layer + LayersN * (tY * level0.NumTilesX + tX)];
      var flat = ts.FlatTileInfos[(int)(ti.FlatTileIndex & 0xFFFFFF)];
      ColorRgba32[] tile = Transcode(flat.PageFileIndex, flat.pageIndex, flat.TileIndex, fmt);
      if (tile.Length != TW*TH) throw new Exception("tile pixel count mismatch " + tile.Length);
      if (tangent) for (int i=0;i<tile.Length;i++) { tile[i].b = defB; tile[i].a = defA; }
      for (uint yRow=0; yRow<THn; yRow++) {
        int srcStart = (int)((yRow + Border) * TW + Border);
        int dstStart = (int)((cy*THn + yRow) * tw + cx*TWn);
        Array.Copy(tile, srcStart, pixels, dstStart, (int)TWn);
      }
    }
    // Tiles are authored for DirectX bottom-up pages; flipping keeps the stock CLI's TGA orientation.
    WriteTga(outPath, pixels, (int)tw, (int)th, true);
  }

  static void WriteTga(string path, ColorRgba32[] pixels, int w, int h, bool flipVertical) {
    Directory.CreateDirectory(Path.GetDirectoryName(Path.GetFullPath(path)));
    byte[] header = new byte[18];
    header[2] = 2; // uncompressed true-color
    BitConverter.GetBytes((ushort)w).CopyTo(header, 12);
    BitConverter.GetBytes((ushort)h).CopyTo(header, 14);
    header[16] = 32; header[17] = 0x28; // 8 alpha bits, top-left origin
    byte[] row = new byte[w*4];
    using var fs = new FileStream(path, FileMode.Create, FileAccess.Write);
    fs.Write(header, 0, 18);
    for (int y=0; y<h; y++) {
      int sy = flipVertical ? (h-1-y) : y;
      for (int x=0; x<w; x++) { var p = pixels[sy*w+x]; row[x*4]=p.b; row[x*4+1]=p.g; row[x*4+2]=p.r; row[x*4+3]=p.a; }
      fs.Write(row, 0, row.Length);
    }
  }
}
