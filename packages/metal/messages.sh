# The messages generate.sh binds, class by class; sourced by it.

bind NSString +stringWithUTF8String: UTF8String
bind NSURL +fileURLWithPath:
bind NSError localizedDescription code domain userInfo
bind NSArray count objectAtIndex: +arrayWithObjects:count:
bind NSDictionary count objectForKey:
bind NSProcessInfo +processInfo operatingSystemVersion
bind NSData bytes length +dataWithBytes:length:

bind MTLDevice name registryID hasUnifiedMemory isLowPower isRemovable supportsFamily: supportsRaytracing supports32BitFloatFiltering \
    argumentBuffersSupport readWriteTextureSupport supportsBCTextureCompression isDepth24Stencil8PixelFormatSupported maxBufferLength \
    recommendedMaxWorkingSetSize currentAllocatedSize maxThreadsPerThreadgroup maxThreadgroupMemoryLength \
    supportsTextureSampleCount: supportsCounterSampling: counterSets sampleTimestamps:gpuTimestamp: \
    newCommandQueueWithMaxCommandBufferCount: newBufferWithLength:options: newTextureWithDescriptor: newTextureWithDescriptor:iosurface:plane: newSamplerStateWithDescriptor: \
    newDepthStencilStateWithDescriptor: newLibraryWithSource:options:error: newLibraryWithData:error: \
    newRenderPipelineStateWithDescriptor:options:reflection:error: \
    newComputePipelineStateWithDescriptor:options:reflection:error: newFence newSharedEvent \
    newBinaryArchiveWithDescriptor:error: newCounterSampleBufferWithDescriptor:error: \
    newResidencySetWithDescriptor:error: accelerationStructureSizesWithDescriptor: newAccelerationStructureWithSize:
bind MTLCounterSet name
each MTLCounterSampleBufferDescriptor counterSet label storageMode sampleCount
bind MTLCounterSampleBuffer resolveCounterRange: sampleCount

bind MTLResource setLabel: label
bind MTLBuffer contents length gpuAddress
each MTLTextureDescriptor textureType pixelFormat width height depth mipmapLevelCount sampleCount arrayLength \
    storageMode hazardTrackingMode usage allowGPUOptimizedContents
bind MTLTexture newTextureViewWithPixelFormat:textureType:levels:slices: gpuResourceID width height pixelFormat textureType
each MTLSamplerDescriptor minFilter magFilter mipFilter maxAnisotropy sAddressMode tAddressMode rAddressMode \
    borderColor normalizedCoordinates lodMinClamp lodMaxClamp lodBias compareFunction supportArgumentBuffers label
bind MTLSamplerState gpuResourceID

each MTLCompileOptions languageVersion mathMode
bind MTLLibrary functionNames newFunctionWithName: newFunctionWithName:constantValues:error: setLabel:
bind MTLFunction functionType name functionConstantsDictionary setLabel:
bind MTLFunctionConstantValues reset
each MTLFence label
bind MTLSharedEvent signaledValue setSignaledValue: waitUntilSignaledValue:timeoutMS: setLabel:

bind MTLRenderPipelineReflection vertexBindings fragmentBindings
bind MTLComputePipelineReflection bindings
bind MTLBinding name type index isUsed isArgument access
bind MTLBufferBinding bufferDataSize bufferStructType
bind MTLStructType members
bind MTLStructMember name offset dataType argumentIndex arrayType structType pointerType textureReferenceType
bind MTLArrayType arrayLength elementType argumentIndexStride stride elementStructType elementPointerType elementTextureReferenceType
bind MTLPointerType access
bind MTLTextureReferenceType access

each MTLStencilDescriptor stencilCompareFunction stencilFailureOperation depthFailureOperation \
    depthStencilPassOperation readMask writeMask
each MTLDepthStencilDescriptor depthCompareFunction frontFaceStencil backFaceStencil label
bind MTLDepthStencilDescriptor isDepthWriteEnabled setDepthWriteEnabled:

each MTLVertexBufferLayoutDescriptor stride stepFunction stepRate
bind MTLVertexBufferLayoutDescriptorArray objectAtIndexedSubscript:
each MTLVertexAttributeDescriptor format offset bufferIndex
bind MTLVertexAttributeDescriptorArray objectAtIndexedSubscript:
bind MTLVertexDescriptor +vertexDescriptor layouts attributes

each MTLRenderPassAttachmentDescriptor texture level slice depthPlane resolveTexture resolveLevel resolveSlice \
    resolveDepthPlane loadAction storeAction
each MTLRenderPassColorAttachmentDescriptor clearColor
each MTLRenderPassDepthAttachmentDescriptor clearDepth depthResolveFilter
each MTLRenderPassStencilAttachmentDescriptor clearStencil stencilResolveFilter
bind MTLRenderPassColorAttachmentDescriptorArray objectAtIndexedSubscript:
each MTLRenderPassSampleBufferAttachmentDescriptor sampleBuffer startOfVertexSampleIndex endOfVertexSampleIndex \
    startOfFragmentSampleIndex endOfFragmentSampleIndex
bind MTLRenderPassSampleBufferAttachmentDescriptorArray objectAtIndexedSubscript:
bind MTLRenderPassDescriptor +renderPassDescriptor colorAttachments depthAttachment stencilAttachment \
    sampleBufferAttachments
each MTLRenderPassDescriptor renderTargetArrayLength renderTargetWidth renderTargetHeight defaultRasterSampleCount

each MTLRenderPipelineColorAttachmentDescriptor pixelFormat sourceRGBBlendFactor destinationRGBBlendFactor \
    rgbBlendOperation sourceAlphaBlendFactor destinationAlphaBlendFactor alphaBlendOperation writeMask
bind MTLRenderPipelineColorAttachmentDescriptor setBlendingEnabled:
bind MTLRenderPipelineColorAttachmentDescriptorArray objectAtIndexedSubscript:
each MTLRenderPipelineDescriptor label vertexFunction fragmentFunction vertexDescriptor rasterSampleCount \
    depthAttachmentPixelFormat stencilAttachmentPixelFormat inputPrimitiveTopology binaryArchives
bind MTLRenderPipelineDescriptor colorAttachments setAlphaToCoverageEnabled: setRasterizationEnabled:
each MTLComputePipelineDescriptor label computeFunction binaryArchives threadGroupSizeIsMultipleOfThreadExecutionWidth
bind MTLRenderPipelineState label maxTotalThreadsPerThreadgroup
bind MTLComputePipelineState maxTotalThreadsPerThreadgroup threadExecutionWidth

bind MTLComputePassDescriptor +computePassDescriptor
each MTLComputePassDescriptor dispatchType
bind MTLBlitPassDescriptor +blitPassDescriptor sampleBufferAttachments
bind MTLBlitPassSampleBufferAttachmentDescriptorArray objectAtIndexedSubscript:
each MTLBlitPassSampleBufferAttachmentDescriptor sampleBuffer startOfEncoderSampleIndex endOfEncoderSampleIndex

each MTLBinaryArchiveDescriptor url
bind MTLBinaryArchive addComputePipelineFunctionsWithDescriptor:error: addRenderPipelineFunctionsWithDescriptor:error: \
    serializeToURL:error: setLabel:
each MTLResidencySetDescriptor label initialCapacity
bind MTLResidencySet addAllocation: removeAllocation: commit allocationCount

bind MTLPrimitiveAccelerationStructureDescriptor +descriptor
each MTLAccelerationStructureDescriptor usage
each MTLPrimitiveAccelerationStructureDescriptor geometryDescriptors
each MTLAccelerationStructureGeometryDescriptor opaque allowDuplicateIntersectionFunctionInvocation
bind MTLAccelerationStructureTriangleGeometryDescriptor +descriptor
each MTLAccelerationStructureTriangleGeometryDescriptor vertexBuffer vertexBufferOffset vertexFormat vertexStride \
    indexBuffer indexBufferOffset indexType triangleCount transformationMatrixBuffer \
    transformationMatrixBufferOffset transformationMatrixLayout
bind MTLAccelerationStructureBoundingBoxGeometryDescriptor +descriptor
each MTLAccelerationStructureBoundingBoxGeometryDescriptor boundingBoxBuffer boundingBoxBufferOffset \
    boundingBoxStride boundingBoxCount
bind MTLInstanceAccelerationStructureDescriptor +descriptor
each MTLInstanceAccelerationStructureDescriptor instanceDescriptorBuffer instanceDescriptorBufferOffset \
    instanceDescriptorStride instanceCount instanceDescriptorType
bind MTLAccelerationStructure size gpuResourceID

bind MTLCommandEncoder endEncoding pushDebugGroup: popDebugGroup insertDebugSignpost: setLabel:
bind MTLBlitCommandEncoder copyFromBuffer:sourceOffset:toBuffer:destinationOffset:size: \
    copyFromBuffer:sourceOffset:sourceBytesPerRow:sourceBytesPerImage:sourceSize:toTexture:destinationSlice:destinationLevel:destinationOrigin:options: \
    copyFromTexture:sourceSlice:sourceLevel:sourceOrigin:sourceSize:toBuffer:destinationOffset:destinationBytesPerRow:destinationBytesPerImage:options: \
    copyFromTexture:sourceSlice:sourceLevel:sourceOrigin:sourceSize:toTexture:destinationSlice:destinationLevel:destinationOrigin: \
    fillBuffer:range:value: generateMipmapsForTexture: updateFence: waitForFence:
bind MTLComputeCommandEncoder setComputePipelineState: setBytes:length:atIndex: setBuffer:offset:atIndex: \
    setStageInRegion: dispatchThreadgroups:threadsPerThreadgroup: \
    dispatchThreadgroupsWithIndirectBuffer:indirectBufferOffset:threadsPerThreadgroup: updateFence: waitForFence: \
    memoryBarrierWithScope: useResources:count:usage: useResource:usage:
bind MTLRenderCommandEncoder setRenderPipelineState: setVertexBytes:length:atIndex: setVertexBuffer:offset:atIndex: \
    setFragmentBytes:length:atIndex: setFragmentBuffer:offset:atIndex: setViewport: setScissorRect: \
    setFrontFacingWinding: setCullMode: setDepthClipMode: setDepthBias:slopeScale:clamp: setTriangleFillMode: \
    setBlendColorRed:green:blue:alpha: setDepthStencilState: setStencilFrontReferenceValue:backReferenceValue: \
    drawPrimitives:vertexStart:vertexCount:instanceCount:baseInstance: \
    drawIndexedPrimitives:indexCount:indexType:indexBuffer:indexBufferOffset:instanceCount:baseVertex:baseInstance: \
    drawIndexedPrimitives:indexType:indexBuffer:indexBufferOffset:indirectBuffer:indirectBufferOffset: \
    drawPrimitives:indirectBuffer:indirectBufferOffset: \
    updateFence:afterStages: waitForFence:beforeStages: useResources:count:usage:stages: \
    sampleCountersInBuffer:atSampleIndex:withBarrier:
bind MTLAccelerationStructureCommandEncoder \
    buildAccelerationStructure:descriptor:scratchBuffer:scratchBufferOffset: updateFence: waitForFence: \
    refitAccelerationStructure:descriptor:destination:scratchBuffer:scratchBufferOffset: \
    writeCompactedAccelerationStructureSize:toBuffer:offset: \
    copyAndCompactAccelerationStructure:toAccelerationStructure: \
    useResources:count:usage:

bind MTLDrawable drawableID
bind MTLCommandBufferDescriptor
each MTLCommandBufferDescriptor retainedReferences errorOptions
bind MTLCommandBuffer label commit waitUntilCompleted status error logs setLabel: GPUStartTime GPUEndTime \
    pushDebugGroup: popDebugGroup presentDrawable: encodeWaitForEvent:value: encodeSignalEvent:value: \
    blitCommandEncoder blitCommandEncoderWithDescriptor: computeCommandEncoderWithDescriptor: \
    renderCommandEncoderWithDescriptor: accelerationStructureCommandEncoder
bind MTLCommandBufferEncoderInfo label errorState
bind MTLCommandQueue commandBufferWithDescriptor: setLabel: addResidencySet: removeResidencySet:
bind MTLFunctionLog type debugLocation

bind CALayer bounds contentsScale setContentsScale: setBounds:
each CAMetalLayer device pixelFormat framebufferOnly drawableSize maximumDrawableCount presentsWithTransaction \
    colorspace wantsExtendedDynamicRangeContent displaySyncEnabled allowsNextDrawableTimeout
bind CAMetalLayer nextDrawable residencySet
bind CAMetalDrawable texture
