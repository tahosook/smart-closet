import vm from 'node:vm';
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createGasEnvironment } from './helpers/gas-test-helpers.mjs';
import {
  VALID_PHOTO_IDS_STORAGE_KEY,
  clearLocalPhotoCache,
  inspectLocalPhotoStatus,
  runUnifiedSyncFlow,
  syncDriveImages,
} from '../../src/utils/imageSyncService.ts';

describe('GAS Google Drive Image Sync, Upload & Delete', () => {
  test('TC 12: Google Drive image sync (getImageSyncPlan & fetchImages) and folder switch partial failure regression', () => {
    const token = 'token-img-sync-test';
    const { context } = createGasEnvironment(token);
    vm.runInContext('setupSpreadsheet()', context);

    const noFolderReq = {
      postData: {
        contents: JSON.stringify({
          token,
          action: 'getImageSyncPlan',
          localMeta: {},
        }),
      },
    };
    context.mockReqNoFolder = noFolderReq;
    const noFolderRes = JSON.parse(vm.runInContext('doPost(mockReqNoFolder).getContent()', context));
    assert.equal(noFolderRes.ok, false);
    assert.ok(noFolderRes.error.includes('画像フォルダ ID'));

    const pushFolderReq = {
      postData: {
        contents: JSON.stringify({
          token,
          action: 'push',
          imageFolderId: 'folder-12345',
        }),
      },
    };
    context.mockPushFolder = pushFolderReq;
    const pushRes = JSON.parse(vm.runInContext('doPost(mockPushFolder).getContent()', context));
    assert.equal(pushRes.ok, true);
    assert.equal(pushRes.imageFolderId, 'folder-12345');

    const t_old = 1700000000000;
    const t_new = 1700005000000;
    let passedQuery = '';

    context.Drive = {
      Files: {
        list: (params) => {
          passedQuery = params.q;
          if (params.pageSize === 1) {
            return { files: [{ modifiedTime: new Date(t_new).toISOString() }] };
          }
          return {
            files: [
              { id: 'f1_old', name: 's1.jpg', modifiedTime: new Date(t_old).toISOString(), size: 50000 },
              {
                id: 'f1_new',
                name: 'S1.JPG',
                modifiedTime: new Date(t_new).toISOString(),
                size: 60000,
                thumbnailLink: 'https://lh3.googleusercontent.com/d/xxx=s220',
              },
              { id: 'f2', name: 'p2.png', modifiedTime: new Date(t_new).toISOString(), size: 80000 },
              { id: 'f3', name: 'p3.heic', modifiedTime: new Date(t_new).toISOString(), size: 100000 },
              { id: 'f_huge', name: 'P4.jpg', modifiedTime: new Date(t_new).toISOString(), size: 3 * 1024 * 1024 },
            ],
          };
        },
      },
    };

    const planReq = {
      postData: {
        contents: JSON.stringify({
          token,
          action: 'getImageSyncPlan',
          localMeta: {
            S1: t_new,
            P2: t_old,
          },
        }),
      },
    };
    context.mockPlanReq = planReq;
    const planRes = JSON.parse(vm.runInContext('doPost(mockPlanReq).getContent()', context));
    assert.equal(planRes.ok, true);
    assert.ok(passedQuery.includes('trashed = false'), 'Drive search query must include trashed = false');
    assert.deepEqual(planRes.validItemIds, ['P2', 'P4', 'S1']);
    assert.deepEqual(planRes.neededItemIds, ['P2', 'P4']);
    assert.ok(planRes.files, 'planRes.files must be present');
    assert.equal(planRes.files['P2'].fileId, 'f2');
    assert.equal(planRes.files['P4'].fileId, 'f_huge');
    assert.equal(planRes.files['S1'], undefined, 'S1 is not in neededItemIds so must not be in files');
    assert.ok(
      planRes.warnings && planRes.warnings.some((w) => w.includes('p3.heic')),
      'Warning for HEIC format must be returned'
    );

    context.DriveApp = {
      getFileById: (id) => ({
        getSize: () => (id === 'f_huge' ? 3 * 1024 * 1024 : 10000),
        getBlob: () => ({
          getContentType: () => 'image/jpeg',
          getBytes: () => Buffer.from('mock-bytes-data'),
        }),
      }),
    };

    const fetchReq = {
      postData: {
        contents: JSON.stringify({
          token,
          action: 'fetchImages',
          itemIds: ['P2', 'P4'],
        }),
      },
    };
    context.mockFetchReq = fetchReq;
    const fetchRes = JSON.parse(vm.runInContext('doPost(mockFetchReq).getContent()', context));
    assert.equal(fetchRes.ok, true);
    assert.ok(fetchRes.images['P2'], 'P2 must be fetched as Base64 data URL');
    assert.equal(fetchRes.images['P4'], undefined, 'P4 exceeds 2MB and must be skipped');
    assert.ok(fetchRes.warnings.some((w) => w.includes('2MB')), 'Warning for 2MB limit must be recorded');

    // Regression: Folder switch with partial failure leaves no stale image & retries
    let currentSyncedFolderId = 'folder-A';
    let localImages = {
      S1: 'data:image/jpeg;base64,blob_A_s1',
      P4: 'data:image/jpeg;base64,blob_A_p4_old',
    };
    let localMeta = {
      S1: t_new,
      P4: t_new,
    };

    const targetFolderId = 'folder-B';
    const isDifferentFolder = Boolean(currentSyncedFolderId && currentSyncedFolderId !== targetFolderId);
    assert.equal(isDifferentFolder, true, 'isDifferentFolder must be true');

    const planLocalMeta = isDifferentFolder ? {} : localMeta;
    assert.deepEqual(planLocalMeta, {}, 'localMeta must be empty on folder change');

    const switchPlanReq = {
      postData: {
        contents: JSON.stringify({
          token,
          action: 'getImageSyncPlan',
          imageFolderId: targetFolderId,
          localMeta: planLocalMeta,
        }),
      },
    };
    context.mockSwitchPlanReq = switchPlanReq;
    const switchPlanRes = JSON.parse(vm.runInContext('doPost(mockSwitchPlanReq).getContent()', context));
    assert.equal(switchPlanRes.ok, true);
    assert.ok(switchPlanRes.validItemIds.includes('P4'), 'P4 must be in validItemIds of folder-B');
    assert.ok(switchPlanRes.neededItemIds.includes('P4'), 'P4 must be in neededItemIds');

    if (isDifferentFolder && switchPlanRes.validItemIds.length > 0) {
      localImages = {};
      localMeta = {};
    }
    assert.equal(localImages['P4'], undefined, 'Old P4 image must be cleared before chunk fetch');

    const fetchChunkReq = {
      postData: {
        contents: JSON.stringify({
          token,
          action: 'fetchImages',
          imageFolderId: targetFolderId,
          itemIds: switchPlanRes.neededItemIds,
        }),
      },
    };
    context.mockFetchChunkReq = fetchChunkReq;
    const fetchChunkRes = JSON.parse(vm.runInContext('doPost(mockFetchChunkReq).getContent()', context));
    assert.equal(fetchChunkRes.ok, true);
    assert.ok(fetchChunkRes.images['S1']);
    assert.equal(fetchChunkRes.images['P4'], undefined, 'P4 must fail due to 2MB limit in folder-B');

    for (const [id, dataUrl] of Object.entries(fetchChunkRes.images)) {
      localImages[id] = dataUrl;
      localMeta[id] = fetchChunkRes.timestamps[id];
    }
    currentSyncedFolderId = targetFolderId;

    assert.equal(
      localImages['P4'],
      undefined,
      'P4 must NOT retain old folder image; must be undefined (SVG fallback)'
    );
    assert.equal(localMeta['P4'], undefined, 'P4 must NOT be in localMeta (treated as unacquired)');

    const isDifferentFolder2 = Boolean(currentSyncedFolderId && currentSyncedFolderId !== targetFolderId);
    assert.equal(isDifferentFolder2, false, 'Subsequent sync is same folder');
    const nextPlanLocalMeta = isDifferentFolder2 ? {} : localMeta;
    assert.ok(nextPlanLocalMeta['S1'], 'S1 has localMeta');
    assert.equal(nextPlanLocalMeta['P4'], undefined, 'P4 does not have localMeta');

    const retryPlanReq = {
      postData: {
        contents: JSON.stringify({
          token,
          action: 'getImageSyncPlan',
          imageFolderId: targetFolderId,
          localMeta: nextPlanLocalMeta,
        }),
      },
    };
    context.mockRetryPlanReq = retryPlanReq;
    const retryPlanRes = JSON.parse(vm.runInContext('doPost(mockRetryPlanReq).getContent()', context));
    assert.equal(retryPlanRes.ok, true);
    assert.equal(
      retryPlanRes.neededItemIds.includes('S1'),
      false,
      'S1 already acquired, must not be in neededItemIds'
    );
    assert.ok(
      retryPlanRes.neededItemIds.includes('P4'),
      'Unacquired P4 must be automatically re-targeted in next sync'
    );
  });

  test('TC 19: uploadImage Fail-Closed auth, server SSOT folder enforcement & overwrite', () => {
    const correctToken = 'upload-secret-token-777';
    const { ss, context } = createGasEnvironment(correctToken);
    vm.runInContext('setupSpreadsheet()', context);

    const unauthUploadReq = {
      postData: {
        contents: JSON.stringify({
          action: 'uploadImage',
          itemId: 'P16',
          base64Data: Buffer.from('fake-image-bytes').toString('base64'),
        }),
      },
    };
    context.mockUnauthUpload = unauthUploadReq;
    const unauthRes = JSON.parse(vm.runInContext('doPost(mockUnauthUpload).getContent()', context));
    assert.equal(unauthRes.ok, false, 'Unauthenticated uploadImage request must be rejected');
    assert.match(unauthRes.error, /認証エラー/, 'Must return authentication error');

    const wrongTokenReq = {
      postData: {
        contents: JSON.stringify({
          action: 'uploadImage',
          token: 'wrong-token',
          itemId: 'P16',
          base64Data: Buffer.from('fake-image-bytes').toString('base64'),
        }),
      },
    };
    context.mockWrongToken = wrongTokenReq;
    const wrongRes = JSON.parse(vm.runInContext('doPost(mockWrongToken).getContent()', context));
    assert.equal(wrongRes.ok, false, 'Wrong token must be rejected');

    const noConfigFolderReq = {
      postData: {
        contents: JSON.stringify({
          action: 'uploadImage',
          token: correctToken,
          imageFolderId: 'attacker-folder-id',
          itemId: 'P16',
          base64Data: Buffer.from('fake-image-bytes').toString('base64'),
        }),
      },
    };
    context.mockNoConfigFolder = noConfigFolderReq;
    const noConfigFolderRes = JSON.parse(
      vm.runInContext('doPost(mockNoConfigFolder).getContent()', context)
    );
    assert.equal(noConfigFolderRes.ok, false, 'Must fail when meta_config does not have imageFolderId');
    assert.ok(noConfigFolderRes.error.includes('画像フォルダ ID が未設定'), 'Error message must state missing config');

    const serverFolderSSOT = 'folder-ssot-strictly-used';
    const metaSheet = ss.getSheetByName('meta_config');
    metaSheet.appendRow(['imageFolderId', serverFolderSSOT, new Date().toISOString()]);

    let requestedFolderId = '';
    let createdFileName = '';
    let trashedFilesCount = 0;
    const createdFilesMap = new Map();

    context.DriveApp = {
      getFolderById: (folderId) => {
        requestedFolderId = folderId;
        return {
          getName: () => 'SSOT_Folder',
          getFilesByName: (fileName) => {
            const files = createdFilesMap.get(fileName) || [];
            let idx = 0;
            return {
              hasNext: () => idx < files.length,
              next: () => {
                files[idx++];
                return {
                  setTrashed: (val) => {
                    if (val) trashedFilesCount++;
                  },
                };
              },
            };
          },
          createFile: (blob) => {
            createdFileName = blob.getName();
            const fileObj = {
              id: 'file_' + blob.getName(),
              name: blob.getName(),
              modifiedTime: Date.now(),
            };
            const existing = createdFilesMap.get(blob.getName()) || [];
            createdFilesMap.set(blob.getName(), [...existing, fileObj]);
            return {
              getId: () => fileObj.id,
              getLastUpdated: () => new Date(fileObj.modifiedTime),
            };
          },
        };
      },
    };

    const uploadReqWithAttackerFolder = {
      postData: {
        contents: JSON.stringify({
          action: 'uploadImage',
          token: correctToken,
          imageFolderId: 'malicious-folder-specified-by-client',
          itemId: 'p16',
          mimeType: 'image/jpeg',
          base64Data: Buffer.from('valid-small-jpeg-data').toString('base64'),
        }),
      },
    };
    context.mockUploadClientReq = uploadReqWithAttackerFolder;
    const uploadSuccessRes = JSON.parse(
      vm.runInContext('doPost(mockUploadClientReq).getContent()', context)
    );
    assert.equal(uploadSuccessRes.ok, true, 'Upload should succeed');
    assert.equal(uploadSuccessRes.itemId, 'P16', 'Item ID should be normalized to uppercase');
    assert.equal(
      requestedFolderId,
      serverFolderSSOT,
      'Upload MUST strictly use server meta_config imageFolderId, completely ignoring client-provided folder ID'
    );
    assert.equal(createdFileName, 'P16.jpg', 'Created file must be named {ITEM_ID}.jpg');

    const secondUploadReq = {
      postData: {
        contents: JSON.stringify({
          action: 'uploadImage',
          token: correctToken,
          itemId: 'P16',
          mimeType: 'image/jpeg',
          base64Data: Buffer.from('updated-jpeg-data').toString('base64'),
        }),
      },
    };
    context.mockSecondUpload = secondUploadReq;
    const secondRes = JSON.parse(vm.runInContext('doPost(mockSecondUpload).getContent()', context));
    assert.equal(secondRes.ok, true);
    assert.equal(trashedFilesCount, 1, 'Previous file with same name must be moved to trash');

    let shouldFailTrash = true;
    let newFileCreatedOnFail = false;
    context.DriveApp.getFolderById = () => ({
      getName: () => 'SSOT_Folder',
      getFilesByName: () => {
        let count = 0;
        return {
          hasNext: () => count === 0,
          next: () => {
            count++;
            return {
              setTrashed: () => {
                if (shouldFailTrash) throw new Error('Permission denied on DriveApp.setTrashed');
              },
            };
          },
        };
      },
      createFile: () => {
        newFileCreatedOnFail = true;
        return { getId: () => 'unexpected', getLastUpdated: () => new Date() };
      },
    });

    const failTrashReq = {
      postData: {
        contents: JSON.stringify({
          action: 'uploadImage',
          token: correctToken,
          itemId: 'P16',
          mimeType: 'image/jpeg',
          base64Data: Buffer.from('data-when-trash-fails').toString('base64'),
        }),
      },
    };
    context.mockFailTrash = failTrashReq;
    const failTrashRes = JSON.parse(vm.runInContext('doPost(mockFailTrash).getContent()', context));
    assert.equal(failTrashRes.ok, false, 'Must fail when setTrashed fails');
    assert.equal(newFileCreatedOnFail, false, 'New file MUST NOT be created if trashing old file fails');
    assert.ok(failTrashRes.error.includes('ゴミ箱退避に失敗'), 'Error message must specify trash failure');

    const hugeData = Buffer.alloc(3 * 1024 * 1024, 'a').toString('base64');
    const hugeUploadReq = {
      postData: {
        contents: JSON.stringify({
          action: 'uploadImage',
          token: correctToken,
          itemId: 'P16',
          base64Data: hugeData,
        }),
      },
    };
    context.mockHugeUpload = hugeUploadReq;
    const hugeRes = JSON.parse(vm.runInContext('doPost(mockHugeUpload).getContent()', context));
    assert.equal(hugeRes.ok, false, 'Over-sized image must be rejected');
    assert.ok(hugeRes.error.includes('2MB'), 'Error message must specify 2MB limit');
  });

  test('TC 27: fetchImages batch scan skipping & backward compatibility', () => {
    const token = 'token-perf-test';
    const { context } = createGasEnvironment(token);
    vm.runInContext('setupSpreadsheet()', context);

    const pushFolderReq = {
      postData: {
        contents: JSON.stringify({
          token,
          action: 'push',
          imageFolderId: 'folder-perf-123',
        }),
      },
    };
    context.mockPushFolder = pushFolderReq;
    const pushRes = JSON.parse(vm.runInContext('doPost(mockPushFolder).getContent()', context));
    assert.equal(pushRes.ok, true);

    const mockFiles = [];
    const baseTime = 1700000000000;
    for (let i = 1; i <= 9; i++) {
      mockFiles.push({
        id: `file_s${i}`,
        name: `S${i}.jpg`,
        modifiedTime: new Date(baseTime + i * 1000).toISOString(),
        thumbnailLink: `https://lh3.googleusercontent.com/d/s${i}=s220`,
        size: 50000,
        mimeType: 'image/jpeg',
      });
      mockFiles.push({
        id: `file_p${i}`,
        name: `P${i}.jpg`,
        modifiedTime: new Date(baseTime + (i + 10) * 1000).toISOString(),
        thumbnailLink: `https://lh3.googleusercontent.com/d/p${i}=s220`,
        size: 60000,
        mimeType: 'image/jpeg',
      });
    }

    let folderScanCount = 0;
    context.Drive = {
      Files: {
        list: (params) => {
          if (params.pageSize === 1) {
            return { files: [{ modifiedTime: new Date(baseTime).toISOString() }] };
          }
          folderScanCount++;
          return { files: mockFiles };
        },
      },
    };

    context.UrlFetchApp = {
      fetch: (url) => ({
        getResponseCode: () => 200,
        getBlob: () => ({
          getContentType: () => 'image/jpeg',
          getBytes: () => Buffer.from('mock-bytes-' + url),
        }),
      }),
    };

    const planReq = {
      postData: {
        contents: JSON.stringify({
          token,
          action: 'getImageSyncPlan',
          imageFolderId: 'folder-perf-123',
          localMeta: {},
        }),
      },
    };
    context.mockPlanReq = planReq;
    const planRes = JSON.parse(vm.runInContext('doPost(mockPlanReq).getContent()', context));

    assert.equal(planRes.ok, true);
    assert.equal(planRes.validItemIds.length, 18);
    assert.equal(planRes.neededItemIds.length, 18);
    assert.equal(folderScanCount, 1, 'getImageSyncPlan must scan image folder exactly once');

    assert.ok(planRes.files, 'getImageSyncPlan response must include files map');
    assert.equal(Object.keys(planRes.files).length, 18);
    for (const id of planRes.neededItemIds) {
      const fileInfo = planRes.files[id];
      assert.ok(fileInfo, `File info for ${id} must be present`);
      assert.ok(fileInfo.fileId, `fileId for ${id} must be present`);
      assert.ok(fileInfo.thumbnailLink, `thumbnailLink for ${id} must be present`);
      assert.ok(typeof fileInfo.modifiedTime === 'number', `modifiedTime for ${id} must be a number`);
      assert.equal(fileInfo.mimeType, 'image/jpeg');
      assert.ok(typeof fileInfo.size === 'number', `size for ${id} must be a number`);
    }

    const CHUNK_SIZE = 6;
    let totalFetchedImages = 0;

    for (let i = 0; i < planRes.neededItemIds.length; i += CHUNK_SIZE) {
      const chunk = planRes.neededItemIds.slice(i, i + CHUNK_SIZE);
      const chunkFiles = {};
      for (const id of chunk) {
        if (planRes.files[id]) {
          chunkFiles[id] = planRes.files[id];
        }
      }

      const fetchReq = {
        postData: {
          contents: JSON.stringify({
            token,
            action: 'fetchImages',
            imageFolderId: 'folder-perf-123',
            itemIds: chunk,
            files: chunkFiles,
          }),
        },
      };
      context.mockFetchChunk = fetchReq;
      const fetchRes = JSON.parse(vm.runInContext('doPost(mockFetchChunk).getContent()', context));

      assert.equal(fetchRes.ok, true);
      for (const id of chunk) {
        assert.ok(fetchRes.images[id], `Image for ${id} must be returned`);
        assert.ok(fetchRes.timestamps[id], `Timestamp for ${id} must be returned`);
        totalFetchedImages++;
      }

      assert.equal(
        folderScanCount,
        1,
        `scanImageFolder count must remain 1 after chunk ${i / CHUNK_SIZE + 1} fetch`
      );
    }

    assert.equal(totalFetchedImages, 18, 'All 18 images must be fetched across 3 chunks');
    assert.equal(folderScanCount, 1, 'Total scanImageFolder calls during full sync must be EXACTLY 1');

    const legacyReq = {
      postData: {
        contents: JSON.stringify({
          token,
          action: 'fetchImages',
          imageFolderId: 'folder-perf-123',
          itemIds: ['S1', 'P1'],
        }),
      },
    };
    context.mockLegacyReq = legacyReq;
    const legacyRes = JSON.parse(vm.runInContext('doPost(mockLegacyReq).getContent()', context));
    assert.equal(legacyRes.ok, true);
    assert.ok(legacyRes.images['S1']);
    assert.ok(legacyRes.images['P1']);
    assert.equal(folderScanCount, 2, 'scanImageFolder must be invoked when files is omitted');

    const partialFilesReq = {
      postData: {
        contents: JSON.stringify({
          token,
          action: 'fetchImages',
          imageFolderId: 'folder-perf-123',
          itemIds: ['S2', 'P2'],
          files: { S2: planRes.files['S2'] },
        }),
      },
    };
    context.mockPartialReq = partialFilesReq;
    const partialRes = JSON.parse(vm.runInContext('doPost(mockPartialReq).getContent()', context));
    assert.equal(partialRes.ok, true);
    assert.ok(partialRes.images['S2']);
    assert.ok(partialRes.images['P2'], 'P2 image must be fetched via scanImageFolder fallback');
    assert.equal(folderScanCount, 3, 'scanImageFolder must be invoked when files is incomplete');

    const emptyFilesReq = {
      postData: {
        contents: JSON.stringify({
          token,
          action: 'fetchImages',
          imageFolderId: 'folder-perf-123',
          itemIds: ['S3'],
          files: {},
        }),
      },
    };
    context.mockEmptyReq = emptyFilesReq;
    const emptyRes = JSON.parse(vm.runInContext('doPost(mockEmptyReq).getContent()', context));
    assert.equal(emptyRes.ok, true);
    assert.ok(emptyRes.images['S3']);
    assert.equal(folderScanCount, 4, 'scanImageFolder must be invoked when files is {}');

    const corruptFilesReq = {
      postData: {
        contents: JSON.stringify({
          token,
          action: 'fetchImages',
          imageFolderId: 'folder-perf-123',
          itemIds: ['S4'],
          files: { S4: { name: 'S4.jpg' } },
        }),
      },
    };
    context.mockCorruptReq = corruptFilesReq;
    const corruptRes = JSON.parse(vm.runInContext('doPost(mockCorruptReq).getContent()', context));
    assert.equal(corruptRes.ok, true);
    assert.ok(corruptRes.images['S4']);
    assert.equal(folderScanCount, 5, 'scanImageFolder must be invoked when file info is corrupt');

    const mixedCaseReq = {
      postData: {
        contents: JSON.stringify({
          token,
          action: 'fetchImages',
          imageFolderId: 'folder-perf-123',
          itemIds: ['s5', 'P5'],
          files: {
            S5: planRes.files['S5'],
            p5: planRes.files['P5'],
          },
        }),
      },
    };
    context.mockMixedCaseReq = mixedCaseReq;
    const mixedCaseRes = JSON.parse(vm.runInContext('doPost(mockMixedCaseReq).getContent()', context));
    assert.equal(mixedCaseRes.ok, true);
    assert.ok(mixedCaseRes.images['S5']);
    assert.ok(mixedCaseRes.images['P5']);
    assert.equal(
      folderScanCount,
      5,
      'scanImageFolder must be skipped when all files are complete regardless of case'
    );
  });

  test('TC 32: deleteImages handler executes setTrashed in GAS VM & rejects unauthenticated requests', () => {
    const token = 'delete-secret-token';
    const { ss, context } = createGasEnvironment(token);
    vm.runInContext('setupSpreadsheet()', context);

    // Fail-closed check
    context.mockUnauthDelete = {
      postData: {
        contents: JSON.stringify({
          action: 'deleteImages',
          itemIds: ['S1'],
        }),
      },
    };
    const unauthRes = JSON.parse(vm.runInContext('doPost(mockUnauthDelete).getContent()', context));
    assert.equal(unauthRes.ok, false);
    assert.match(unauthRes.error, /認証エラー/);

    // Configure SSOT folder
    ss.getSheetByName('meta_config').appendRow(['imageFolderId', 'folder-delete-ssot', new Date().toISOString()]);

    const trashedNames = [];
    const existingFiles = new Set(['S1.jpg', 'P2.jpg']);
    context.DriveApp = {
      getFolderById: (folderId) => {
        assert.equal(folderId, 'folder-delete-ssot');
        return {
          getFilesByName: (fileName) => {
            let returned = false;
            return {
              hasNext: () => existingFiles.has(fileName) && !returned,
              next: () => {
                returned = true;
                return {
                  setTrashed: (flag) => {
                    if (flag) trashedNames.push(fileName);
                  },
                };
              },
            };
          },
        };
      },
    };

    context.mockDeleteReq = {
      postData: {
        contents: JSON.stringify({
          action: 'deleteImages',
          token,
          itemIds: ['s1', 'P99'],
        }),
      },
    };
    const deleteRes = JSON.parse(vm.runInContext('doPost(mockDeleteReq).getContent()', context));
    assert.equal(deleteRes.ok, true);
    assert.deepEqual(deleteRes.deletedItemIds, ['S1']);
    assert.deepEqual(deleteRes.notFoundItemIds, ['P99']);
    assert.deepEqual(trashedNames, ['S1.jpg']);
  });

  test('TC 46: imageSyncService folder switch, chunked fetch partial failure retry, prune safety guard & unified sync flow', async () => {
    const createMockStorage = (initial = {}) => {
      const store = new Map(Object.entries(initial));
      return {
        getItem: (k) => (store.has(k) ? store.get(k) : null),
        setItem: (k, v) => store.set(k, v),
        removeItem: (k) => store.delete(k),
      };
    };

    // 1. inspectLocalPhotoStatus: folder difference, missing valid ID, timestamp check, unset folder
    const statusUnset = await inspectLocalPhotoStatus(
      { imageFolderId: undefined, imagesLastUpdatedAt: 5000 },
      { getAllImageKeysFn: async () => ['S1', 'P1'] }
    );
    assert.deepEqual(statusUnset, { localImageCount: 2, hasPhotoUpdate: false });

    const statusFolderDiff = await inspectLocalPhotoStatus(
      { imageFolderId: 'folder-B', imagesLastUpdatedAt: 1000 },
      {
        getAllImageKeysFn: async () => ['S1'],
        getLocalImageMetaFn: async () => ({ S1: 2000 }),
        getSyncedFolderIdFn: () => 'folder-A',
        storage: createMockStorage({ [VALID_PHOTO_IDS_STORAGE_KEY]: '["S1"]' }),
      }
    );
    assert.equal(statusFolderDiff.hasPhotoUpdate, true);

    const statusMissingValid = await inspectLocalPhotoStatus(
      { imageFolderId: 'folder-A', imagesLastUpdatedAt: 1000 },
      {
        getAllImageKeysFn: async () => ['S1'],
        getLocalImageMetaFn: async () => ({ S1: 2000 }),
        getSyncedFolderIdFn: () => 'folder-A',
        storage: createMockStorage({ [VALID_PHOTO_IDS_STORAGE_KEY]: '["S1","P1"]' }),
      }
    );
    assert.equal(statusMissingValid.hasPhotoUpdate, true);

    const statusUpToDate = await inspectLocalPhotoStatus(
      { imageFolderId: 'folder-A', imagesLastUpdatedAt: 2000 },
      {
        getAllImageKeysFn: async () => ['S1', 'P1'],
        getLocalImageMetaFn: async () => ({ S1: 2000, P1: 2000 }),
        getSyncedFolderIdFn: () => 'folder-A',
        storage: createMockStorage({ [VALID_PHOTO_IDS_STORAGE_KEY]: '["S1","P1"]' }),
      }
    );
    assert.deepEqual(statusUpToDate, { localImageCount: 2, hasPhotoUpdate: false });

    // 2. syncDriveImages: folder switch clears cache + 7 items split into 6+1 chunks + Issue #4 files forwarded
    const events = [];
    const savedBatches = [];
    const storage2 = createMockStorage();
    let syncedFolderSaved = null;

    const sevenIds = ['S1', 'S2', 'S3', 'S4', 'S5', 'S6', 'P1'];
    const planFiles = Object.fromEntries(
      sevenIds.map((id) => [id, { fileId: `file_${id}`, modifiedTime: 5000 }])
    );

    const switchRes = await syncDriveImages(
      {
        webAppUrl: 'https://example.com/exec',
        secretToken: 'tok',
        folderId: 'folder-new',
        onProgress: (txt) => events.push(`progress:${txt}`),
      },
      {
        getSyncedFolderIdFn: () => 'folder-old',
        setSyncedFolderIdFn: (f) => {
          syncedFolderSaved = f;
        },
        getLocalImageMetaFn: async () => ({ S99: 9999 }),
        clearAllImagesFn: async () => {
          events.push('clearAllImages');
        },
        dataUrlToBlobFn: async (url) => ({ size: url.length }),
        saveImageBlobsFn: async (blobs, ts) => {
          savedBatches.push({ keys: Object.keys(blobs), ts });
          events.push(`save:${Object.keys(blobs).join(',')}`);
        },
        pruneImagesFn: async (validIds) => {
          events.push(`prune:${validIds.length}`);
          return { prunedIds: [], skipped: false };
        },
        getAllImageKeysFn: async () => sevenIds,
        storage: storage2,
        fetchFn: async (_url, init) => {
          const body = JSON.parse(init.body);
          if (body.action === 'getImageSyncPlan') {
            assert.deepEqual(
              body.localMeta,
              {},
              'Folder switch must clear localMeta passed to getImageSyncPlan'
            );
            return {
              ok: true,
              json: async () => ({
                ok: true,
                validItemIds: sevenIds,
                neededItemIds: sevenIds,
                imagesLastUpdatedAt: 5000,
                warnings: ['HEIC warning'],
                files: planFiles,
              }),
            };
          }
          if (body.action === 'fetchImages') {
            events.push(`fetch:${body.itemIds.join(',')}`);
            assert.equal(Object.keys(body.files).length, body.itemIds.length);
            return {
              ok: true,
              json: async () => ({
                ok: true,
                images: Object.fromEntries(body.itemIds.map((id) => [id, `data:img/${id}`])),
                timestamps: Object.fromEntries(body.itemIds.map((id) => [id, 5000])),
              }),
            };
          }
          throw new Error(`Unexpected action: ${body.action}`);
        },
      }
    );

    assert.equal(switchRes.ok, true);
    assert.equal(switchRes.updatedCount, 7);
    assert.equal(syncedFolderSaved, 'folder-new');
    assert.deepEqual(JSON.parse(storage2.getItem(VALID_PHOTO_IDS_STORAGE_KEY)), sevenIds);
    assert.deepEqual(switchRes.warnings, ['HEIC warning']);
    assert.equal(savedBatches.length, 2);
    assert.equal(savedBatches[0].keys.length, 6);
    assert.equal(savedBatches[1].keys.length, 1);
    assert.ok(events.indexOf('clearAllImages') < events.indexOf('fetch:S1,S2,S3,S4,S5,S6'));

    // 3. Partial chunk failure must not commit syncedFolderId / valid_photo_ids or run prune
    const partialStorage = createMockStorage({ [VALID_PHOTO_IDS_STORAGE_KEY]: '["OLD"]' });
    let partialSyncedFolder = 'folder-old';
    let pruneCalledOnFail = false;

    const partialRes = await syncDriveImages(
      {
        webAppUrl: 'https://example.com/exec',
        secretToken: 'tok',
        folderId: 'folder-old',
      },
      {
        getSyncedFolderIdFn: () => 'folder-old',
        setSyncedFolderIdFn: (f) => {
          partialSyncedFolder = f;
        },
        getLocalImageMetaFn: async () => ({}),
        clearAllImagesFn: async () => {},
        dataUrlToBlobFn: async (url) => ({ size: url.length }),
        saveImageBlobsFn: async () => {},
        pruneImagesFn: async () => {
          pruneCalledOnFail = true;
          return { prunedIds: [], skipped: false };
        },
        getAllImageKeysFn: async () => [],
        storage: partialStorage,
        fetchFn: async (_url, init) => {
          const body = JSON.parse(init.body);
          if (body.action === 'getImageSyncPlan') {
            return {
              ok: true,
              json: async () => ({
                ok: true,
                validItemIds: sevenIds,
                neededItemIds: sevenIds,
                imagesLastUpdatedAt: 6000,
              }),
            };
          }
          if (body.itemIds.includes('P1')) {
            return { ok: false, status: 500, json: async () => ({ ok: false }) };
          }
          return {
            ok: true,
            json: async () => ({
              ok: true,
              images: Object.fromEntries(body.itemIds.map((id) => [id, `data:${id}`])),
              timestamps: Object.fromEntries(body.itemIds.map((id) => [id, 6000])),
            }),
          };
        },
      }
    );
    assert.equal(partialRes.ok, false);
    assert.match(partialRes.error, /HTTPエラー 500/);
    assert.equal(partialSyncedFolder, 'folder-old');
    assert.equal(partialStorage.getItem(VALID_PHOTO_IDS_STORAGE_KEY), '["OLD"]');
    assert.equal(pruneCalledOnFail, false);

    // 4. pruneImages safety guard respects user confirmation decision
    const pruneCalls = [];
    const confirmAcceptedRes = await syncDriveImages(
      {
        webAppUrl: 'https://example.com/exec',
        secretToken: 'tok',
        folderId: 'folder-a',
        confirmPrune: async (msg, reason) => {
          assert.equal(reason, 'rapid_decrease');
          assert.ok(msg.includes('大幅に減少'));
          return true;
        },
      },
      {
        getSyncedFolderIdFn: () => 'folder-a',
        setSyncedFolderIdFn: () => {},
        getLocalImageMetaFn: async () => ({ S1: 1000 }),
        pruneImagesFn: async (_ids, force = false) => {
          pruneCalls.push(force);
          if (!force) return { prunedIds: [], skipped: true, reason: 'rapid_decrease' };
          return { prunedIds: ['S2', 'S3'], skipped: false };
        },
        getAllImageKeysFn: async () => ['S1'],
        storage: createMockStorage(),
        fetchFn: async () => ({
          ok: true,
          json: async () => ({
            ok: true,
            validItemIds: ['S1'],
            neededItemIds: [],
            imagesLastUpdatedAt: 1000,
          }),
        }),
      }
    );
    assert.equal(confirmAcceptedRes.ok, true);
    assert.equal(confirmAcceptedRes.prunedCount, 2);
    assert.deepEqual(pruneCalls, [false, true]);

    // 5. clearLocalPhotoCache removes stored valid IDs and clears IndexedDB store
    const clearStorage = createMockStorage({ [VALID_PHOTO_IDS_STORAGE_KEY]: '["S1"]' });
    let clearedDb = false;
    await clearLocalPhotoCache({
      clearAllImagesFn: async () => {
        clearedDb = true;
      },
      storage: clearStorage,
    });
    assert.equal(clearedDb, true);
    assert.equal(clearStorage.getItem(VALID_PHOTO_IDS_STORAGE_KEY), null);

    // 6. runUnifiedSyncFlow ordering & abort on push failure
    const order = [];
    const dirtySuccess = await runUnifiedSyncFlow({
      isDirty: true,
      pushToGas: async () => {
        order.push('push');
        return true;
      },
      pullFromGas: async () => {
        order.push('pull');
        return true;
      },
      getLatestFolderId: () => 'folder-latest',
      syncImagesFn: async (fid) => {
        order.push(`images:${fid}`);
        return true;
      },
    });
    assert.equal(dirtySuccess.ok, true);
    assert.deepEqual(order, ['push', 'pull', 'images:folder-latest']);

    const failOrder = [];
    const dirtyPushFail = await runUnifiedSyncFlow({
      isDirty: true,
      pushToGas: async () => {
        failOrder.push('push');
        return false;
      },
      pullFromGas: async () => {
        failOrder.push('pull');
        return true;
      },
      getLatestFolderId: () => 'folder-latest',
      syncImagesFn: async () => {
        failOrder.push('images');
        return true;
      },
    });
    assert.equal(dirtyPushFail.ok, false);
    assert.equal(dirtyPushFail.stage, 'data');
    assert.deepEqual(failOrder, ['push']);
  });

  test('TC 47: uploadImage and deleteImages trash non-.jpg and mixed-case variants consistently with scanImageFolder', () => {
    const token = 'non-jpg-sync-token';
    const { ss, context } = createGasEnvironment(token);
    vm.runInContext('setupSpreadsheet()', context);
    ss.getSheetByName('meta_config').appendRow(['imageFolderId', 'folder-non-jpg-ssot', new Date().toISOString()]);

    const driveFiles = [
      { id: 'f_s1_png', name: 'S1.png', trashed: false, modifiedTime: 1000 },
      { id: 'f_s1_upper_jpg', name: 's1.JPG', trashed: false, modifiedTime: 2000 },
      { id: 'f_s1_webp', name: 'S1.webp', trashed: false, modifiedTime: 3000 },
      { id: 'f_s1_already_trashed', name: 'S1.jpeg', trashed: true, modifiedTime: 500 },
      { id: 'f_s10_jpg', name: 'S10.jpg', trashed: false, modifiedTime: 4000 },
      { id: 'f_s1_heic', name: 'S1.heic', trashed: false, modifiedTime: 4500 },
      { id: 'f_p2_jpeg', name: 'p2.jpeg', trashed: false, modifiedTime: 5000 },
      { id: 'f_s2_png', name: 'S2.PNG', trashed: false, modifiedTime: 6000 },
    ];
    let trashFailForName = null;

    const wrapFile = (entry) => ({
      getId: () => entry.id,
      getName: () => entry.name,
      isTrashed: () => entry.trashed,
      getLastUpdated: () => new Date(entry.modifiedTime),
      setTrashed: (flag) => {
        if (trashFailForName && entry.name === trashFailForName) {
          throw new Error(`Simulated trash failure for ${entry.name}`);
        }
        entry.trashed = Boolean(flag);
      },
    });

    context.DriveApp = {
      getFolderById: (folderId) => {
        assert.equal(folderId, 'folder-non-jpg-ssot');
        return {
          getName: () => 'SSOT_NonJpg_Folder',
          getFiles: () => {
            const active = driveFiles.filter((f) => !f.trashed);
            let idx = 0;
            return {
              hasNext: () => idx < active.length,
              next: () => wrapFile(active[idx++]),
            };
          },
          getFilesByName: () => {
            throw new Error('getFilesByName should not be used when getFiles is available');
          },
          createFile: (blob) => {
            const newEntry = {
              id: 'f_created_' + blob.getName() + '_' + (driveFiles.length + 1),
              name: blob.getName(),
              trashed: false,
              modifiedTime: Date.now(),
            };
            driveFiles.push(newEntry);
            return wrapFile(newEntry);
          },
        };
      },
    };

    // 1. Failing to trash a non-.jpg variant must abort before creating new S1.jpg
    trashFailForName = 'S1.webp';
    context.mockFailNonJpgTrashReq = {
      postData: {
        contents: JSON.stringify({
          action: 'uploadImage',
          token,
          itemId: 's1',
          mimeType: 'image/jpeg',
          base64Data: Buffer.from('replacement-jpeg').toString('base64'),
        }),
      },
    };
    const failUploadRes = JSON.parse(
      vm.runInContext('doPost(mockFailNonJpgTrashReq).getContent()', context)
    );
    assert.equal(failUploadRes.ok, false);
    assert.match(failUploadRes.error, /S1\.webp/);
    assert.equal(
      driveFiles.some((f) => f.name === 'S1.jpg' && !f.trashed),
      false,
      'New S1.jpg must not be created if trashing non-.jpg variant fails'
    );

    // 2. Successful upload of s1 trashes S1.png, s1.JPG, S1.webp and creates single active S1.jpg
    trashFailForName = null;
    context.mockUploadNonJpgReq = {
      postData: {
        contents: JSON.stringify({
          action: 'uploadImage',
          token,
          itemId: 's1',
          mimeType: 'image/jpeg',
          base64Data: Buffer.from('canonical-s1-jpeg').toString('base64'),
        }),
      },
    };
    const uploadRes = JSON.parse(
      vm.runInContext('doPost(mockUploadNonJpgReq).getContent()', context)
    );
    assert.equal(uploadRes.ok, true);
    assert.equal(uploadRes.itemId, 'S1');

    const activeNamesAfterUpload = driveFiles.filter((f) => !f.trashed).map((f) => f.name);
    assert.deepEqual(
      activeNamesAfterUpload.sort(),
      ['S1.heic', 'S1.jpg', 'S10.jpg', 'S2.PNG', 'p2.jpeg'],
      'Only canonical S1.jpg should remain for S1 while non-target IDs and unsupported formats remain untouched'
    );
    assert.equal(driveFiles.find((f) => f.id === 'f_s1_png').trashed, true);
    assert.equal(driveFiles.find((f) => f.id === 'f_s1_upper_jpg').trashed, true);
    assert.equal(driveFiles.find((f) => f.id === 'f_s1_webp').trashed, true);

    // 3. deleteImages trashes non-.jpg variants (p2.jpeg, S2.PNG) as well as S1.jpg without leaving orphans
    context.mockDeleteNonJpgReq = {
      postData: {
        contents: JSON.stringify({
          action: 'deleteImages',
          token,
          itemIds: ['p2', 'S2', 's1', 'P2', 'P99'],
        }),
      },
    };
    const deleteRes = JSON.parse(
      vm.runInContext('doPost(mockDeleteNonJpgReq).getContent()', context)
    );
    assert.equal(deleteRes.ok, true);
    assert.deepEqual(deleteRes.deletedItemIds, ['P2', 'S2', 'S1']);
    assert.deepEqual(deleteRes.notFoundItemIds, ['P99']);

    const activeNamesAfterDelete = driveFiles.filter((f) => !f.trashed).map((f) => f.name);
    assert.deepEqual(
      activeNamesAfterDelete.sort(),
      ['S1.heic', 'S10.jpg'],
      'All deleted IDs including .jpeg and .PNG must be trashed while S10.jpg and S1.heic stay active'
    );
  });
});
