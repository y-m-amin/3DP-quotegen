import React, { useState, Suspense, useEffect, useMemo } from 'react';
import { Canvas, useLoader } from '@react-three/fiber';
import { STLLoader } from 'three/examples/jsm/loaders/STLLoader';
import * as THREE from 'three';
import { OrbitControls, Center } from '@react-three/drei';
import { Upload, Calculator, Coins, Box, Clock, Settings2 } from 'lucide-react';

const API_KEY = import.meta.env.VITE_CLOUD_SLICER_API_KEY;
const USD_TO_BDT = 120; // Manual conversion rate

const ModelViewer = ({ url }) => {
  const geometry = useLoader(STLLoader, url);

  const normalizedGeometry = useMemo(() => {
    const g = geometry.clone();
    g.computeBoundingBox();
    g.computeVertexNormals();

    const box = g.boundingBox;
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();

    box.getSize(size);
    box.getCenter(center);

    g.translate(-center.x, -center.y, -center.z);

    const maxDim = Math.max(size.x, size.y, size.z);
    if (maxDim > 0) {
      const scale = 50 / maxDim;
      g.scale(scale, scale, scale);
    }

    return g;
  }, [geometry]);

  const material = useMemo(() => {
    return new THREE.MeshStandardMaterial({
      color: '#6366f1',
      metalness: 0.1,
      roughness: 0.35,
    });
  }, []);

  useEffect(() => {
    return () => {
      normalizedGeometry.dispose();
      material.dispose();
    };
  }, [normalizedGeometry, material]);

  return <mesh geometry={normalizedGeometry} material={material} castShadow receiveShadow />;
};

export default function App() {
  const [file, setFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState(null);
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  // Configuration State
  const [config, setConfig] = useState({
    printer_profile: 'bambu_a1_04',
    material: 'pla',
    infill_density: '20',
    layer_height: '0.2',
    support_material: '1', // 1 for Yes, 0 for No
  });

  const handleConfigChange = (e) => {
    const { name, value } = e.target;
    setConfig((prev) => ({ ...prev, [name]: value }));
  };

  const handleFileUpload = (e) => {
    const uploadedFile = e.target.files[0];
    if (uploadedFile) {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      setFile(uploadedFile);
      setPreviewUrl(URL.createObjectURL(uploadedFile));
      setResult(null);
      setError(null);
    }
  };

  async function createSliceJob(file, config) {
    const form = new FormData();
    form.append('model', file);
    form.append('printer_profile', config.printer_profile);
    form.append('material', config.material);
    form.append('infill_density', config.infill_density);
    form.append('layer_height', config.layer_height);
    form.append('support_material', config.support_material);
    
    // Core costs in USD for the API
    form.append('hourly_print_cost', '1');
    form.append('material_cost_per_kg', '20');
    form.append('currency', 'USD');

    const response = await fetch('https://api.cloudslicer.io/v1/slice', {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${API_KEY}`,
      },
      body: form,
    });

    const data = await response.json();
    if (!response.ok || !data?.job_id) {
      throw new Error(data?.message || 'Failed to create slicing job');
    }
    return data;
  }

  async function getSliceStatus(jobId) {
    const response = await fetch(`https://api.cloudslicer.io/v1/slice/${jobId}`, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${API_KEY}`,
      },
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data?.message || 'Failed to fetch status');
    return data;
  }

  async function pollSliceUntilDone(jobId) {
    const start = Date.now();
    while (true) {
      const data = await getSliceStatus(jobId);
      if (data.status === 'completed') return data;
      if (data.status === 'failed' || data.status === 'error') throw new Error('Slicing failed');
      if (Date.now() - start > 120000) throw new Error('Slicing timed out');
      await new Promise((resolve) => setTimeout(resolve, 2500));
    }
  }

  const generateQuote = async () => {
    if (!file) return;
    setLoading(true);
    setError(null);
    setResult(null);

    try {
      const job = await createSliceJob(file, config);
      const finalData = await pollSliceUntilDone(job.job_id);

      const grams = Math.ceil(finalData?.results?.material?.weight_grams ?? 0);
      const minutes = Math.round((finalData?.results?.print_time?.seconds ?? 0) / 60);
      const usdTotal = finalData?.results?.costs?.total ?? 0;
      
      setResult({
        weight: grams,
        priceBDT: usdTotal * USD_TO_BDT, // Convert here
        timeFormatted: finalData?.results?.print_time?.formatted ?? `${minutes}m`,
      });
    } catch (err) {
      setError(err.message || 'Something went wrong');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    return () => { if (previewUrl) URL.revokeObjectURL(previewUrl); };
  }, [previewUrl]);

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col font-sans text-slate-900">
      <nav className="bg-white border-b px-6 py-4 shadow-sm flex justify-between items-center">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 bg-indigo-600 rounded-lg flex items-center justify-center text-white font-black italic">B</div>
          <h1 className="text-xl font-bold tracking-tight">3D Print Studio <span className="text-indigo-600">BD</span></h1>
        </div>
      </nav>

      <main className="max-w-7xl mx-auto w-full grid grid-cols-1 lg:grid-cols-12 gap-8 p-6 flex-grow">
        <div className="lg:col-span-4 space-y-4">
          <div className="bg-white p-6 rounded-3xl shadow-sm border border-slate-200">
            <h2 className="text-xs font-bold text-slate-400 uppercase tracking-widest mb-4 flex items-center gap-2">
              <Settings2 size={14}/> Parameters
            </h2>

            {/* Dropdowns Container */}
            <div className="grid grid-cols-1 gap-3 mb-6">
              <div>
                <label className="text-[10px] font-bold text-slate-500 uppercase ml-1">Printer</label>
                <select name="printer_profile" value={config.printer_profile} onChange={handleConfigChange} className="w-full bg-slate-50 border-none rounded-xl px-4 py-2 text-sm font-medium focus:ring-2 focus:ring-indigo-500">
                  <option value="bambu_a1_04">Bambu A1 (0.4mm)</option>
                  <option value="bambu_a1_mini_04">Bambu A1 Mini</option>
                  <option value="prusa_mk4_04">Prusa MK4</option>
                  <option value="ender3_v3_se_04">Ender 3 V3 SE</option>
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[10px] font-bold text-slate-500 uppercase ml-1">Material</label>
                  <select name="material" value={config.material} onChange={handleConfigChange} className="w-full bg-slate-50 border-none rounded-xl px-4 py-2 text-sm font-medium focus:ring-2 focus:ring-indigo-500">
                    <option value="pla">PLA</option>
                    <option value="petg">PETG</option>
                    <option value="abs">ABS</option>
                    <option value="tpu">TPU</option>
                  </select>
                </div>
                <div>
                  <label className="text-[10px] font-bold text-slate-500 uppercase ml-1">Support</label>
                  <select name="support_material" value={config.support_material} onChange={handleConfigChange} className="w-full bg-slate-50 border-none rounded-xl px-4 py-2 text-sm font-medium focus:ring-2 focus:ring-indigo-500">
                    <option value="1">Yes (Auto)</option>
                    <option value="0">No Support</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[10px] font-bold text-slate-500 uppercase ml-1">Infill (%)</label>
                  <select name="infill_density" value={config.infill_density} onChange={handleConfigChange} className="w-full bg-slate-50 border-none rounded-xl px-4 py-2 text-sm font-medium focus:ring-2 focus:ring-indigo-500">
                    <option value="10">10% (Light)</option>
                    <option value="20">20% (Standard)</option>
                    <option value="40">40% (Strong)</option>
                    <option value="100">100% (Solid)</option>
                  </select>
                </div>
                <div>
                  <label className="text-[10px] font-bold text-slate-500 uppercase ml-1">Quality</label>
                  <select name="layer_height" value={config.layer_height} onChange={handleConfigChange} className="w-full bg-slate-50 border-none rounded-xl px-4 py-2 text-sm font-medium focus:ring-2 focus:ring-indigo-500">
                    <option value="0.12">0.12mm (Fine)</option>
                    <option value="0.2">0.20mm (Standard)</option>
                    <option value="0.28">0.28mm (Draft)</option>
                  </select>
                </div>
              </div>
            </div>

            <label className="flex flex-col items-center justify-center w-full h-24 border-2 border-dashed border-slate-100 rounded-2xl cursor-pointer hover:bg-indigo-50 transition-all mb-4">
              <Upload size={20} className="text-slate-300 mb-1" />
              <span className="text-xs font-medium text-slate-400">{file ? file.name : 'Upload STL'}</span>
              <input type="file" className="hidden" accept=".stl" onChange={handleFileUpload} />
            </label>

            <button
              onClick={generateQuote}
              disabled={!file || loading}
              className="w-full bg-indigo-600 hover:bg-indigo-700 text-white font-bold py-4 rounded-2xl disabled:bg-slate-200 flex items-center justify-center gap-2 transition-all"
            >
              {loading ? 'Slicing...' : <><Calculator size={18} /> Calculate Price</>}
            </button>
            {error && <p className="text-red-500 text-[10px] mt-3 text-center font-bold">{error}</p>}
          </div>

          {result && (
            <div className="bg-white p-6 rounded-3xl shadow-xl border-2 border-indigo-100 animate-in fade-in zoom-in duration-300">
              <div className="flex justify-between items-end mb-6">
                <div>
                  <p className="text-indigo-400 text-[10px] font-bold uppercase mb-1 tracking-tighter">Est. Price (BDT)</p>
                  <p className="text-4xl font-black text-slate-800 italic">
                    ৳{Math.round(result.priceBDT).toLocaleString()}
                  </p>
                </div>
                <Coins size={32} className="text-amber-400 mb-1" />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="bg-slate-50 p-3 rounded-xl">
                  <p className="text-[9px] text-slate-400 font-bold uppercase mb-1">Weight</p>
                  <p className="text-sm font-bold flex items-center gap-1"><Box size={12}/> {result.weight}g</p>
                </div>
                <div className="bg-slate-50 p-3 rounded-xl">
                  <p className="text-[9px] text-slate-400 font-bold uppercase mb-1">Time</p>
                  <p className="text-sm font-bold flex items-center gap-1"><Clock size={12}/> {result.timeFormatted}</p>
                </div>
              </div>
            </div>
          )}
        </div>

        <div className="lg:col-span-8 bg-slate-200 rounded-[2rem] overflow-hidden min-h-[500px] relative shadow-inner border-8 border-white">
          {previewUrl ? (
            <Suspense fallback={null}>
              <Canvas camera={{ position: [0, 0, 120], fov: 45 }} gl={{ antialias: true, powerPreference: 'high-performance' }}>
                <color attach="background" args={['#f8fafc']} />
                <ambientLight intensity={1.5} />
                <directionalLight position={[10, 10, 10]} intensity={1} />
                <Center>
                  <ModelViewer key={previewUrl} url={previewUrl} />
                </Center>
                <OrbitControls makeDefault />
              </Canvas>
            </Suspense>
          ) : (
            <div className="h-full flex flex-col items-center justify-center text-slate-400">
              <Box size={40} className="opacity-20 mb-4" />
              <p className="text-sm font-bold tracking-widest uppercase opacity-40">Waiting for Model</p>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}